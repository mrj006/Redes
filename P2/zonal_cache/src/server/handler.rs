use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use axum::body::Body;
use axum::extract::{Extension, OriginalUri};
use axum::http::{HeaderMap, Method, StatusCode, Uri};
use axum::response::{IntoResponse, Response};

use crate::auth::middleware::{run_auth, AuthOutcome};
use crate::cache::disk::EntryMeta;
use crate::cache::keys::derive_key;
use crate::cache::LookupOutcome;
use crate::error::backend_error::BackendError;
use crate::error::{generic_box_error, log_error, log_info};
use crate::pattern::matcher::{build_origin_url, find_best_match};
use crate::server::state::AppState;

/// Handler raíz de Layer 5. Maneja CUALQUIER request HTTP entrante
/// (axum lo monta con `any` + path catch-all). Implementa el pipeline:
///
/// 1. Extraer `domain_id` desde el header `Host`. Sin Host → 400.
/// 2. Validar auth contra el Node.js API (api-key o sesión).
/// 3. Pedir la configuración del dominio al cache.
/// 4. Matchear el path entrante contra `config.urls` (gana el patrón
///    con más caracteres literales).
/// 5. Cache de disco: stub Layer 7 (siempre MISS).
/// 6. Derivar la URL del origen del `pattern` matcheado y hacer fetch.
/// 7. Responder.
pub async fn handle_request(
    Extension(state): Extension<Arc<AppState>>,
    OriginalUri(uri): OriginalUri,
    method: Method,
    headers: HeaderMap,
) -> Response {
    let domain_id = match extract_domain_id(&headers, &uri) {
        Some(value) => value,
        None => {
            log_info("400 — missing Host header".to_string());
            return (StatusCode::BAD_REQUEST, "missing Host header").into_response();
        }
    };

    let path = uri.path().to_string();
    log_info(format!("handle {} {}", domain_id, path));

    let config = match state.cache.get_or_fetch(&domain_id).await {
        Ok(config) => config,
        Err(BackendError::DomainNotFound(domain)) => {
            log_info(format!("404 — domain {} not found", domain));
            return (StatusCode::NOT_FOUND, "domain not found").into_response();
        }
        Err(error @ BackendError::Unreachable(_)) => {
            log_error(Box::new(error));
            return (StatusCode::SERVICE_UNAVAILABLE, "config backend unavailable").into_response();
        }
    };

    let matched = match find_best_match(&path, &config.urls) {
        Some(matched) => matched,
        None => {
            log_info(format!("404 — no URL rule matched {} {}", domain_id, path));
            return (StatusCode::NOT_FOUND, "no URL rule matches").into_response();
        }
    };
    log_info(format!("matched url rule '{}'", matched.id));

    // Auth corre DESPUÉS del match porque los métodos permitidos vienen
    // del campo `auth` de la url rule matcheada (per-URL enforcement).
    match run_auth(&headers, &domain_id, &matched.auth, &state).await {
        AuthOutcome::Authenticated => {}
        AuthOutcome::Unauthorized => {
            log_info(format!("401 — auth rejected for {} {}", domain_id, matched.id));
            return (StatusCode::UNAUTHORIZED, "unauthorized").into_response();
        }
        AuthOutcome::Redirect => {
            log_info(format!("302 — redirect to login from {} {}", domain_id, matched.id));
            return build_redirect_to_login(&state.ui_login_url);
        }
        AuthOutcome::ServerError(detail) => {
            log_error(generic_box_error(format!("auth server error: {}", detail)));
            return (StatusCode::SERVICE_UNAVAILABLE, "auth backend unavailable").into_response();
        }
    }

    let origin_url = build_origin_url(&matched.pattern, &path);
    let cache_key = derive_key(&domain_id, &origin_url);
    let ttl_secs = matched.ttl_secs as u64;
    let max_size_mb = matched.max_size_mb;
    let policy_name = matched.policy.clone();
    let url_id = matched.id.clone();
    let method_is_cacheable = method == Method::GET;

    if method_is_cacheable {
        let now = unix_now_secs();
        if let LookupOutcome::Hit(meta, body) = state
            .disk_cache
            .lookup(&domain_id, &url_id, &cache_key, ttl_secs, now)
            .await
        {
            log_info(format!(
                "{} — served {} bytes from disk HIT",
                meta.status,
                body.len()
            ));
            let status =
                StatusCode::from_u16(meta.status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
            return build_relay_response(status, meta.content_type.as_deref(), body);
        }
    }

    log_info(format!("origin fetch {}", origin_url));
    let origin_response = match state.origin_client.fetch(&origin_url).await {
        Ok(response) => response,
        Err(error) => {
            log_error(Box::new(error));
            return (StatusCode::BAD_GATEWAY, "origin fetch failed").into_response();
        }
    };

    let status = origin_response.status;
    let content_type = origin_response.content_type.clone();
    let body = origin_response.body.clone();

    if method_is_cacheable && status.is_success() {
        let meta = EntryMeta {
            url: origin_url.clone(),
            created_at: unix_now_secs(),
            size_bytes: body.len() as u64,
            extension: extract_extension(&path),
            status: status.as_u16(),
            content_type: content_type.clone(),
        };
        if let Err(error) = state
            .disk_cache
            .store(
                &domain_id,
                &url_id,
                &cache_key,
                body.clone(),
                meta,
                max_size_mb,
                &policy_name,
            )
            .await
        {
            log_error(Box::new(error));
        }
    }

    log_info(format!(
        "{} — served {} bytes from origin",
        status.as_u16(),
        body.len()
    ));
    build_relay_response(status, content_type.as_deref(), body)
}

/// Construye una `Response` de axum a partir del status + content-type
/// opcional + body. Usada para servir tanto HIT del cache como MISS post-fetch.
fn build_relay_response(status: StatusCode, content_type: Option<&str>, body: Vec<u8>) -> Response {
    let mut builder = Response::builder().status(status);
    if let Some(ct) = content_type {
        builder = builder.header("content-type", ct);
    }
    builder
        .body(Body::from(body))
        .unwrap_or_else(|_| {
            (StatusCode::INTERNAL_SERVER_ERROR, "response build failed").into_response()
        })
}

/// Extrae la extensión (sin punto, lowercased) del último segmento del
/// path. `/wiki/Rust.html` → `"html"`. `/` o sin extensión → `""`.
fn extract_extension(path: &str) -> String {
    path.rsplit('/')
        .next()
        .and_then(|segment| segment.rsplit_once('.'))
        .map(|(_, ext)| ext.to_ascii_lowercase())
        .unwrap_or_default()
}

/// Devuelve el tiempo actual en segundos desde la epoch Unix. Si el
/// reloj está antes de 1970 (no debería pasar), devuelve 0.
fn unix_now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0)
}

/// Resuelve el `domain_id` de la request soportando HTTP/1.1 y HTTP/2,
/// y traduciendo el nombre al formato que el Node API usa como doc id.
///
/// HTTP/1.1 transporta el host en el header `Host`. HTTP/2 (negociado
/// sobre TLS vía ALPN) no usa ese header: el authority viaja en el
/// pseudo-header `:authority`, que axum expone en el URI. Por eso
/// probamos primero el header `Host` y, si falta o está vacío, caemos
/// al host del URI. El puerto se descarta.
///
/// Después se aplica el slug que usa el Node API al crear el dominio
/// (puntos a guiones, minúsculas), porque el endpoint
/// `/api/cache/domains/:id/config` keyea por ese doc id ya slugificado.
/// El cliente puede mandar `Host: example.com` natural y el cache lo
/// traduce a `example-com`.
pub fn extract_domain_id(headers: &HeaderMap, uri: &Uri) -> Option<String> {
    let from_header = headers
        .get("host")
        .and_then(|value| value.to_str().ok())
        .map(|value| value.trim())
        .filter(|value| !value.is_empty())
        .map(strip_port);

    from_header
        .or_else(|| uri.host().map(strip_port))
        .map(|host| slugify_host(&host))
}

/// Descarta el puerto de un host del estilo `example.com:8443`,
/// devolviendo solo el host. Si no hay puerto, devuelve el host tal cual.
fn strip_port(host: &str) -> String {
    host.split(':').next().unwrap_or(host).to_string()
}

/// Aplica la regla de slug que el Node API usa al persistir el dominio:
/// pasa el host a minúsculas y reemplaza los puntos por guiones. Refleja
/// la lógica del Node API para que el cliente pueda mandar el nombre
/// natural y el cache encuentre el doc id correcto.
fn slugify_host(host: &str) -> String {
    host.to_ascii_lowercase().replace('.', "-")
}

/// Construye una respuesta HTTP 302 al UI de login. Usada cuando el
/// cliente no presenta credenciales o cuando la sesión es inválida.
pub fn build_redirect_to_login(ui_login_url: &str) -> Response {
    Response::builder()
        .status(StatusCode::FOUND)
        .header("Location", ui_login_url)
        .body(Body::empty())
        .unwrap_or_else(|_| {
            (StatusCode::INTERNAL_SERVER_ERROR, "redirect build failed").into_response()
        })
}

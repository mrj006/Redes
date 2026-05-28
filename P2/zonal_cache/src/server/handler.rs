use std::sync::Arc;

use axum::body::Body;
use axum::extract::{Extension, OriginalUri};
use axum::http::{HeaderMap, StatusCode, Uri};
use axum::response::{IntoResponse, Response};

use crate::auth::middleware::{run_auth, AuthOutcome};
use crate::error::backend_error::BackendError;
use crate::error::{log_error, log_info};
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
    headers: HeaderMap,
) -> Response {
    // Paso 1: extraer domain_id desde Host (HTTP/1.1) o desde el
    // authority del URI (HTTP/2 sobre TLS).
    let domain_id = match extract_domain_id(&headers, &uri) {
        Some(value) => value,
        None => {
            log_info("400 — missing Host header".to_string());
            return (StatusCode::BAD_REQUEST, "missing Host header").into_response();
        }
    };

    let path = uri.path().to_string();
    log_info(format!("handle {} {}", domain_id, path));

    // Paso 2: auth.
    match run_auth(&headers, &domain_id, &state).await {
        AuthOutcome::Authenticated => {}
        AuthOutcome::Unauthorized => {
            log_info(format!("401 — auth rejected for {}", domain_id));
            return (StatusCode::UNAUTHORIZED, "unauthorized").into_response();
        }
        AuthOutcome::Redirect => {
            log_info(format!("302 — redirect to login from {}", domain_id));
            return build_redirect_to_login(&state.ui_login_url);
        }
        AuthOutcome::ServerError(detail) => {
            log_error(Box::new(std::io::Error::new(
                std::io::ErrorKind::Other,
                format!("auth server error: {}", detail),
            )));
            return (StatusCode::SERVICE_UNAVAILABLE, "auth backend unavailable").into_response();
        }
    }

    // Paso 3: domain config.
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

    // Paso 4: pattern match contra el path entrante.
    let matched = match find_best_match(&path, &config.urls) {
        Some(matched) => matched,
        None => {
            log_info(format!("404 — no URL rule matched {} {}", domain_id, path));
            return (StatusCode::NOT_FOUND, "no URL rule matches").into_response();
        }
    };
    log_info(format!("matched url rule '{}'", matched.id));

    let origin_url = build_origin_url(&matched.pattern, &path);

    // Paso 5: disk cache stub. Siempre MISS en Layer 5; Layer 7 lo
    // reemplaza por lookup real sobre disco.
    log_info("disk MISS (Layer 7 stub)".to_string());

    // Paso 6: fetch al origen derivado del pattern matcheado.
    log_info(format!("origin fetch {}", origin_url));
    let origin_response = match fetch_origin(&origin_url).await {
        Ok(response) => response,
        Err(error) => {
            log_error(Box::new(error));
            return (StatusCode::BAD_GATEWAY, "origin fetch failed").into_response();
        }
    };

    // Paso 7: relayar status + content-type del origen al cliente.
    log_info(format!(
        "{} — served {} bytes from origin",
        origin_response.status.as_u16(),
        origin_response.body.len()
    ));
    let mut builder = Response::builder().status(origin_response.status);
    if let Some(content_type) = origin_response.content_type {
        builder = builder.header("content-type", content_type);
    }
    builder
        .body(Body::from(origin_response.body))
        .unwrap_or_else(|_| {
            (StatusCode::INTERNAL_SERVER_ERROR, "response build failed").into_response()
        })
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

/// Respuesta del servidor origen lista para relayar al cliente. Contiene
/// el status crudo (no interpretado) + `content-type` si vino + body.
pub struct OriginResponse {
    pub status: StatusCode,
    pub content_type: Option<String>,
    pub body: Vec<u8>,
}

/// Hace GET a la URL del origen ya resuelta y devuelve `OriginResponse`.
/// No interpreta el status: un 404 del origen se devuelve como 404, no
/// como error. Solo falla de red (no resolvió, timeout, etc.) retorna
/// `Err`, que el handler traduce a 502.
///
/// Layer 7 lo reemplazará por un fetcher con disk caching real y manejo
/// de respuestas que no son cuerpos completos (streaming, gzip, etc.).
pub async fn fetch_origin(origin_url: &str) -> Result<OriginResponse, std::io::Error> {
    let response = reqwest::Client::new()
        .get(origin_url)
        .header("User-Agent", "zonal-cache/0.1")
        .send()
        .await
        .map_err(|error| std::io::Error::new(std::io::ErrorKind::Other, error.to_string()))?;

    let status = StatusCode::from_u16(response.status().as_u16())
        .unwrap_or(StatusCode::BAD_GATEWAY);
    let content_type = response
        .headers()
        .get("content-type")
        .and_then(|value| value.to_str().ok())
        .map(|value| value.to_string());

    let bytes = response
        .bytes()
        .await
        .map_err(|error| std::io::Error::new(std::io::ErrorKind::Other, error.to_string()))?;

    Ok(OriginResponse {
        status,
        content_type,
        body: bytes.to_vec(),
    })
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

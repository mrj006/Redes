use std::sync::Arc;

use axum::body::Body;
use axum::extract::{Extension, OriginalUri};
use axum::http::{HeaderMap, StatusCode, Uri};
use axum::response::{IntoResponse, Response};

use crate::auth::middleware::{run_auth, AuthOutcome};
use crate::error::{log_error, log_info};
use crate::pattern::matcher::find_best_match;
use crate::server::state::AppState;

/// Handler raíz de Layer 5. Maneja CUALQUIER request HTTP entrante
/// (axum lo monta con `any` + path catch-all). Implementa el pipeline:
///
/// 1. Extraer `domain_id` desde el header `Host`. Sin Host → 400.
/// 2. Validar auth contra el Node.js API (api-key o sesión).
/// 3. Pedir la configuración del dominio al cache.
/// 4. Hacer pattern match de la URL contra `cfg.urls`.
/// 5. Cache de disco: stub Layer 7 (siempre MISS).
/// 6. Fetch al origen via `ORIGIN_MAP`.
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
    let request_url = build_request_url(&domain_id, &path);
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
        Err(error) => {
            let message = error.to_string();
            if message.contains("domain not found") {
                log_info(format!("404 — domain {} not found", domain_id));
                return (StatusCode::NOT_FOUND, "domain not found").into_response();
            }
            log_error(Box::new(error));
            return (StatusCode::SERVICE_UNAVAILABLE, "config backend unavailable")
                .into_response();
        }
    };

    // Paso 4: pattern match.
    let matched = match find_best_match(&request_url, &config.urls) {
        Some(matched) => matched,
        None => {
            log_info(format!("404 — no URL pattern matched {}", request_url));
            return (StatusCode::NOT_FOUND, "no URL rule matches").into_response();
        }
    };
    log_info(format!("matched url rule '{}'", matched.id));

    // Paso 5: disk cache stub. Siempre MISS en Layer 5; Layer 7 lo
    // reemplaza por lookup real sobre disco.
    log_info("disk MISS (Layer 7 stub)".to_string());

    // Paso 6: fetch al origen.
    let body = match fetch_origin(&domain_id, &path, &state).await {
        Ok(bytes) => bytes,
        Err(error) => {
            log_error(Box::new(error));
            return (StatusCode::BAD_GATEWAY, "origin fetch failed").into_response();
        }
    };

    // Paso 7: responder.
    log_info(format!("200 — served {} bytes", body.len()));
    Response::builder()
        .status(StatusCode::OK)
        .body(Body::from(body))
        .unwrap_or_else(|_| {
            (StatusCode::INTERNAL_SERVER_ERROR, "response build failed").into_response()
        })
}

/// Resuelve el `domain_id` de la request soportando HTTP/1.1 y HTTP/2.
///
/// HTTP/1.1 transporta el host en el header `Host`. HTTP/2 (negociado
/// sobre TLS vía ALPN) no usa ese header: el authority viaja en el
/// pseudo-header `:authority`, que axum expone en el URI. Por eso
/// probamos primero el header `Host` y, si falta o está vacío, caemos
/// al host del URI. El puerto (`host:8443`) se descarta porque los
/// `domain_id` del modelo son nombres pelados.
pub fn extract_domain_id(headers: &HeaderMap, uri: &Uri) -> Option<String> {
    let from_header = headers
        .get("host")
        .and_then(|value| value.to_str().ok())
        .map(|value| value.trim())
        .filter(|value| !value.is_empty())
        .map(strip_port);

    from_header.or_else(|| uri.host().map(strip_port))
}

/// Descarta el puerto de un host del estilo `wikitest:8443`, devolviendo
/// solo `wikitest`. Si no hay puerto, devuelve el host tal cual.
fn strip_port(host: &str) -> String {
    host.split(':').next().unwrap_or(host).to_string()
}

/// Construye la URL canónica que `find_best_match` recibe, concatenando
/// el host con el path. Ejemplo: `("apache.local", "/index.html")` →
/// `"apache.local/index.html"`.
pub fn build_request_url(domain_id: &str, path: &str) -> String {
    // path siempre empieza con '/'; al concatenar evitamos doble slash.
    let path_stripped = path.strip_prefix('/').unwrap_or(path);
    if path_stripped.is_empty() {
        domain_id.to_string()
    } else {
        format!("{}/{}", domain_id, path_stripped)
    }
}

/// Stub de Layer 7. En cache MISS, Layer 5 reenvía la request al
/// origen mapeado en `ORIGIN_MAP`. Si el host no está en el mapa o el
/// fetch falla, devuelve un `io::Error`.
///
/// Layer 7 lo reemplazará por un fetcher con disk caching real,
/// soporte de los 4 tipos de origen del spec, y manejo de respuestas
/// que no son cuerpos completos (streaming, gzip, etc.).
pub async fn fetch_origin(
    domain_id: &str,
    path: &str,
    state: &AppState,
) -> Result<Vec<u8>, std::io::Error> {
    let origin_base = state.origin_map.get(domain_id).ok_or_else(|| {
        std::io::Error::new(
            std::io::ErrorKind::Other,
            format!("no origin mapping for host {}", domain_id),
        )
    })?;

    let url = format!("{}{}", origin_base.trim_end_matches('/'), path);

    let response = reqwest::get(&url)
        .await
        .map_err(|error| std::io::Error::new(std::io::ErrorKind::Other, error.to_string()))?;

    if !response.status().is_success() {
        return Err(std::io::Error::new(
            std::io::ErrorKind::Other,
            format!("origin returned status {}", response.status().as_u16()),
        ));
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|error| std::io::Error::new(std::io::ErrorKind::Other, error.to_string()))?;

    Ok(bytes.to_vec())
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

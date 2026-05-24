//! Módulo `server`: Layer 5 del Zonal Cache.
//!
//! Expone el handler HTTP raíz, el estado compartido entre tareas, y la
//! función `start_server` que arma el router y escucha en el puerto
//! configurado. La lógica de cada paso del pipeline vive en `handler.rs`.

pub mod handler;
pub mod state;

use std::sync::Arc;

use axum::routing::{get, post};
use axum::{Extension, Router};
use tokio::net::TcpListener;

use crate::auth::handlers::{zc_login_get, zc_login_post, zc_logout};
use crate::server::handler::handle_request;
use crate::server::state::AppState;

/// Construye el router de axum. Tiene dos zonas:
///
/// 1. Rutas explícitas `/zc-login` y `/zc-logout` para emitir o limpiar
///    la cookie de sesión. Estos paths empiezan con `zc-` para evitar
///    colisión con dominios reales que podrían tener `/login` propio.
/// 2. Fallback: cualquier otra request entra a `handle_request` y se
///    trata como tráfico proxy, evaluando contra la config del dominio
///    del header `Host`.
///
/// El estado compartido (`AppState`) se inyecta vía `Extension` para
/// que cada handler tenga acceso al cliente Node API, al cache y a la
/// configuración del cookie.
pub fn build_router(state: Arc<AppState>) -> Router {
    Router::new()
        .route("/zc-login", get(zc_login_get).post(zc_login_post))
        .route("/zc-logout", get(zc_logout).post(zc_logout))
        .fallback(handle_request)
        .layer(Extension(state))
}

/// Bindea un `TcpListener` en `0.0.0.0:port` y arranca axum sobre él.
/// Se ejecuta indefinidamente hasta que el proceso reciba una señal
/// (no manejamos shutdown grácil en esta capa; vendría en Layer 9 o
/// como mejora futura).
pub async fn start_server(port: u16, state: Arc<AppState>) -> std::io::Result<()> {
    let listener = TcpListener::bind(("0.0.0.0", port)).await?;
    axum::serve(listener, build_router(state)).await
}

#[cfg(test)]
mod tests {
    use super::handler::{build_request_url, extract_domain_id};
    use axum::http::HeaderMap;

    fn headers_with_host(value: &str) -> HeaderMap {
        let mut headers = HeaderMap::new();
        headers.insert("host", value.parse().unwrap());
        headers
    }

    #[test]
    fn extract_domain_id_returns_host_value() {
        let headers = headers_with_host("apache.local");
        assert_eq!(
            extract_domain_id(&headers),
            Some("apache.local".to_string())
        );
    }

    #[test]
    fn extract_domain_id_returns_none_when_host_missing() {
        let headers = HeaderMap::new();
        assert_eq!(extract_domain_id(&headers), None);
    }

    #[test]
    fn extract_domain_id_returns_none_when_host_empty() {
        let headers = headers_with_host(" ");
        assert_eq!(extract_domain_id(&headers), None);
    }

    #[test]
    fn build_request_url_concatenates_host_and_path() {
        assert_eq!(
            build_request_url("apache.local", "/index.html"),
            "apache.local/index.html"
        );
    }

    #[test]
    fn build_request_url_strips_leading_slash() {
        assert_eq!(
            build_request_url("apache.local", "/api/users"),
            "apache.local/api/users"
        );
    }

    #[test]
    fn build_request_url_handles_root_path() {
        assert_eq!(build_request_url("apache.local", "/"), "apache.local");
    }

    #[test]
    fn build_request_url_handles_empty_path() {
        assert_eq!(build_request_url("apache.local", ""), "apache.local");
    }
}

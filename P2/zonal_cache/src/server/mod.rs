//! Módulo `server`: Layer 5 del Zonal Cache.
//!
//! Expone el handler HTTP raíz, el estado compartido entre tareas, y las
//! funciones `start_server` (HTTP) y `start_server_https` (Layer 8, TLS)
//! que arman el router y escuchan en los puertos configurados. La lógica
//! de cada paso del pipeline vive en `handler.rs`.

pub mod handler;
pub mod state;

use std::net::SocketAddr;
use std::sync::Arc;

use axum::routing::{get, post};
use axum::{Extension, Router};
use axum_server::tls_rustls::RustlsConfig;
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

/// Arranca el servidor HTTPS sobre `0.0.0.0:port` con terminación TLS
/// (Layer 8). Carga el certificado y la llave privada en formato PEM
/// desde las rutas configuradas en `TLS_CERT_PATH` / `TLS_KEY_PATH`.
///
/// axum-server descifra el tráfico entrante y lo entrega al mismo
/// `build_router` que usa el puerto HTTP: la terminación TLS ocurre en
/// el borde, el pipeline interno (auth, cache, match, origen) es
/// idéntico para HTTP y HTTPS.
///
/// Si el certificado o la llave no se pueden leer o son inválidos,
/// `from_pem_file` devuelve un `io::Error` que se propaga: el proceso NO
/// hace downgrade silencioso a HTTP-only, falla explícito. Esto evita
/// servir tráfico sin cifrar cuando el operador creía haber configurado
/// HTTPS.
pub async fn start_server_https(
    port: u16,
    state: Arc<AppState>,
    cert_path: String,
    key_path: String,
) -> std::io::Result<()> {
    let tls_config = RustlsConfig::from_pem_file(cert_path, key_path).await?;
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    axum_server::bind_rustls(addr, tls_config)
        .serve(build_router(state).into_make_service())
        .await
}

#[cfg(test)]
mod tests {
    use super::handler::{build_request_url, extract_domain_id};
    use axum::http::{HeaderMap, Uri};

    fn headers_with_host(value: &str) -> HeaderMap {
        let mut headers = HeaderMap::new();
        headers.insert("host", value.parse().unwrap());
        headers
    }

    /// URI en origin-form (`/get`), como llega en HTTP/1.1: sin authority.
    fn origin_form_uri() -> Uri {
        "/get".parse().unwrap()
    }

    #[test]
    fn extract_domain_id_returns_host_value() {
        let headers = headers_with_host("apache.local");
        assert_eq!(
            extract_domain_id(&headers, &origin_form_uri()),
            Some("apache.local".to_string())
        );
    }

    #[test]
    fn extract_domain_id_returns_none_when_host_missing() {
        let headers = HeaderMap::new();
        assert_eq!(extract_domain_id(&headers, &origin_form_uri()), None);
    }

    #[test]
    fn extract_domain_id_returns_none_when_host_empty() {
        let headers = headers_with_host(" ");
        assert_eq!(extract_domain_id(&headers, &origin_form_uri()), None);
    }

    #[test]
    fn extract_domain_id_strips_port_from_host_header() {
        let headers = headers_with_host("wikitest:8443");
        assert_eq!(
            extract_domain_id(&headers, &origin_form_uri()),
            Some("wikitest".to_string())
        );
    }

    #[test]
    fn extract_domain_id_falls_back_to_uri_authority_for_http2() {
        // HTTP/2: sin header Host, el authority viene en el URI.
        let headers = HeaderMap::new();
        let uri: Uri = "https://wikitest/get".parse().unwrap();
        assert_eq!(
            extract_domain_id(&headers, &uri),
            Some("wikitest".to_string())
        );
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

    #[tokio::test]
    async fn rustls_config_fails_on_missing_cert() {
        use axum_server::tls_rustls::RustlsConfig;

        let result = RustlsConfig::from_pem_file(
            "/nonexistent/zonal/cert.pem",
            "/nonexistent/zonal/key.pem",
        )
        .await;

        assert!(
            result.is_err(),
            "loading TLS config from missing files must fail, not panic or succeed"
        );
    }
}

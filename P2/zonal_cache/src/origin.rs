//! Cliente HTTP reusable hacia los servidores origen. Pool compartido +
//! timeouts para no colgar el handler si el origen no responde.

use std::time::Duration;

use axum::http::StatusCode;
use reqwest::Client;

/// Respuesta cruda del servidor origen lista para relayar al cliente.
/// Incluye el status sin interpretar, el `content-type` si vino, y los
/// bytes del body.
pub struct OriginResponse {
    pub status: StatusCode,
    pub content_type: Option<String>,
    pub body: Vec<u8>,
}

/// Cliente HTTP reusable para hacer fetch al origen real (Apache, Java
/// API, sitio externo). Mantiene el pool de conexiones TCP/TLS de
/// `reqwest::Client` entre requests, evitando handshakes repetidos al
/// mismo host.
pub struct OriginClient {
    http: Client,
}

impl OriginClient {
    /// Construye el cliente con timeouts conservadores y el User-Agent
    /// del Zonal Cache fijo. Pánico controlado al boot si reqwest no
    /// puede armar el builder (no debería pasar con esta config simple).
    pub fn new() -> Self {
        let http = Client::builder()
            .connect_timeout(Duration::from_secs(5))
            .timeout(Duration::from_secs(15))
            .user_agent("zonal-cache/0.1")
            .build()
            .expect("failed to build reqwest Client for OriginClient");
        Self { http }
    }

    /// Hace GET a la URL del origen y devuelve `OriginResponse`. No
    /// interpreta el status del origen: lo relaya tal cual (un 404 del
    /// origen se propaga como 404). `Err` solo por falla de red.
    pub async fn fetch(&self, origin_url: &str) -> Result<OriginResponse, std::io::Error> {
        let response = self
            .http
            .get(origin_url)
            .send()
            .await
            .map_err(to_io_error)?;

        let status = StatusCode::from_u16(response.status().as_u16())
            .unwrap_or(StatusCode::BAD_GATEWAY);
        let content_type = response
            .headers()
            .get("content-type")
            .and_then(|value| value.to_str().ok())
            .map(|value| value.to_string());

        let bytes = response.bytes().await.map_err(to_io_error)?;

        Ok(OriginResponse {
            status,
            content_type,
            body: bytes.to_vec(),
        })
    }
}

impl Default for OriginClient {
    fn default() -> Self {
        Self::new()
    }
}

fn to_io_error(error: reqwest::Error) -> std::io::Error {
    std::io::Error::new(std::io::ErrorKind::Other, error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn origin_client_constructs() {
        let _client = OriginClient::new();
    }

    #[tokio::test]
    async fn fetch_returns_status_and_content_type() {
        let mut server = mockito::Server::new_async().await;
        let mock = server
            .mock("GET", "/hello")
            .with_status(418)
            .with_header("content-type", "text/plain")
            .with_body("teapot body")
            .create_async()
            .await;

        let client = OriginClient::new();
        let url = format!("{}/hello", server.url());
        let response = client.fetch(&url).await.unwrap();

        assert_eq!(response.status.as_u16(), 418);
        assert_eq!(response.content_type.as_deref(), Some("text/plain"));
        assert_eq!(response.body, b"teapot body");
        mock.assert_async().await;
    }

    #[tokio::test]
    async fn fetch_propagates_404_without_error() {
        let mut server = mockito::Server::new_async().await;
        let mock = server
            .mock("GET", "/missing")
            .with_status(404)
            .with_body("not here")
            .create_async()
            .await;

        let client = OriginClient::new();
        let url = format!("{}/missing", server.url());
        let response = client.fetch(&url).await.unwrap();

        assert_eq!(response.status.as_u16(), 404);
        mock.assert_async().await;
    }
}

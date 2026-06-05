//! Módulo `node_api`: cliente HTTPS para hablar con el Node.js API.
//!
//! Expone `NodeApiClient` (en `client.rs`) con cuatro métodos async,
//! uno por endpoint del grupo "cache". Los tests inline en este `mod.rs`
//! usan `mockito` para levantar un servidor HTTP local en cada test y
//! validar deterministicamente el comportamiento de cada método sin
//! tocar la red real.

pub mod client;

#[cfg(test)]
mod tests {
    use super::client::NodeApiClient;

    const SERVER_API_KEY: &str = "test-server-api-key";

    /// Construye un NodeApiClient apuntando al servidor mock.
    fn make_client(base_url: String) -> NodeApiClient {
        NodeApiClient::new(base_url, SERVER_API_KEY.to_string())
    }

    #[tokio::test]
    async fn fetch_domain_config_returns_config_on_200() {
        let mut server = mockito::Server::new_async().await;
        let body = r#"{
            "domain_id": "apache-local",
            "name": "apache.local",
            "urls": [
                {
                    "url_id": "apache-root",
                    "pattern": "http://apache-svc/*",
                    "ttl_secs": 300,
                    "policy": "LRU",
                    "extensions": ["html"],
                    "max_size_mb": 30,
                    "auth": ["apikey", "user-pass"]
                }
            ]
        }"#;

        let mock = server
            .mock("GET", "/api/cache/domains/apache-local/config")
            .match_header("x-api-key", SERVER_API_KEY)
            .with_status(200)
            .with_header("content-type", "application/json")
            .with_body(body)
            .create_async()
            .await;

        let client = make_client(server.url());
        let config = client.fetch_domain_config("apache-local").await.unwrap();

        assert_eq!(config.domain_id, "apache-local");
        assert_eq!(config.name, "apache.local");
        assert_eq!(config.urls.len(), 1);
        assert_eq!(config.urls[0].max_size_mb, 30);
        assert_eq!(config.urls[0].auth, vec!["apikey", "user-pass"]);
        mock.assert_async().await;
    }

    #[tokio::test]
    async fn fetch_domain_config_returns_domain_not_found_on_404() {
        let mut server = mockito::Server::new_async().await;
        let mock = server
            .mock("GET", "/api/cache/domains/missing/config")
            .with_status(404)
            .with_body(r#"{"error":"not found"}"#)
            .create_async()
            .await;

        let client = make_client(server.url());
        let result = client.fetch_domain_config("missing").await;

        assert!(result.is_err());
        let error_message = result.unwrap_err().to_string();
        assert!(
            error_message.contains("domain not found"),
            "expected DomainNotFoundError message, got: {}",
            error_message
        );
        mock.assert_async().await;
    }

    #[tokio::test]
    async fn fetch_domain_config_returns_unreachable_on_500() {
        let mut server = mockito::Server::new_async().await;
        let mock = server
            .mock("GET", "/api/cache/domains/whatever/config")
            .with_status(500)
            .with_body("internal server error")
            .create_async()
            .await;

        let client = make_client(server.url());
        let result = client.fetch_domain_config("whatever").await;

        assert!(result.is_err());
        let error_message = result.unwrap_err().to_string();
        assert!(
            error_message.contains("Node API unreachable"),
            "expected NodeApiUnreachableError, got: {}",
            error_message
        );
        mock.assert_async().await;
    }

    #[tokio::test]
    async fn fetch_domain_config_returns_unreachable_on_malformed_json() {
        let mut server = mockito::Server::new_async().await;
        let mock = server
            .mock("GET", "/api/cache/domains/broken/config")
            .with_status(200)
            .with_header("content-type", "application/json")
            .with_body("not valid json at all")
            .create_async()
            .await;

        let client = make_client(server.url());
        let result = client.fetch_domain_config("broken").await;

        assert!(result.is_err());
        let error_message = result.unwrap_err().to_string();
        assert!(error_message.contains("JSON parse failed"));
        mock.assert_async().await;
    }

    #[tokio::test]
    async fn verify_api_key_returns_true_on_200() {
        let mut server = mockito::Server::new_async().await;
        let mock = server
            .mock("POST", "/api/cache/auth/apikey")
            .match_header("x-api-key", "client-key-abc")
            .with_status(200)
            .with_body(r#"{"valid":true,"domain_id":"apache-local"}"#)
            .create_async()
            .await;

        let client = make_client(server.url());
        let result = client
            .verify_api_key("client-key-abc", "apache-local")
            .await
            .unwrap();

        assert!(result);
        mock.assert_async().await;
    }

    #[tokio::test]
    async fn verify_api_key_returns_false_on_401() {
        let mut server = mockito::Server::new_async().await;
        let mock = server
            .mock("POST", "/api/cache/auth/apikey")
            .with_status(401)
            .with_body(r#"{"error":"invalid"}"#)
            .create_async()
            .await;

        let client = make_client(server.url());
        let result = client
            .verify_api_key("bad-key", "apache-local")
            .await
            .unwrap();

        assert!(!result);
        mock.assert_async().await;
    }

    #[tokio::test]
    async fn login_returns_token_on_200() {
        let mut server = mockito::Server::new_async().await;
        let mock = server
            .mock("POST", "/api/cache/auth/login")
            .with_status(200)
            .with_body(
                r#"{"token":"jwt-abc-def","expires_at":1779617112}"#,
            )
            .create_async()
            .await;

        let client = make_client(server.url());
        let token = client
            .login("alice", "pass123", "apache-local")
            .await
            .unwrap();

        assert_eq!(token.token, "jwt-abc-def");
        assert_eq!(token.expires_at, 1779617112);
        mock.assert_async().await;
    }

    #[tokio::test]
    async fn login_returns_unreachable_on_401() {
        let mut server = mockito::Server::new_async().await;
        let mock = server
            .mock("POST", "/api/cache/auth/login")
            .with_status(401)
            .with_body(r#"{"error":"invalid credentials"}"#)
            .create_async()
            .await;

        let client = make_client(server.url());
        let result = client.login("alice", "wrong", "apache-local").await;

        assert!(result.is_err());
        let error_message = result.unwrap_err().to_string();
        assert!(error_message.contains("invalid credentials"));
        mock.assert_async().await;
    }

    #[tokio::test]
    async fn verify_session_returns_true_on_200() {
        let mut server = mockito::Server::new_async().await;
        let mock = server
            .mock("POST", "/api/cache/auth/validate")
            .match_header("authorization", "Bearer my-session-token")
            .with_status(200)
            .with_body(r#"{"valid":true}"#)
            .create_async()
            .await;

        let client = make_client(server.url());
        let result = client
            .verify_session("my-session-token", "apache-local")
            .await
            .unwrap();

        assert!(result);
        mock.assert_async().await;
    }

    #[tokio::test]
    async fn verify_session_returns_false_on_401() {
        let mut server = mockito::Server::new_async().await;
        let mock = server
            .mock("POST", "/api/cache/auth/validate")
            .with_status(401)
            .with_body(r#"{"valid":false}"#)
            .create_async()
            .await;

        let client = make_client(server.url());
        let result = client
            .verify_session("expired-token", "apache-local")
            .await
            .unwrap();

        assert!(!result);
        mock.assert_async().await;
    }

    #[tokio::test]
    async fn debug_redacts_api_key() {
        let client = NodeApiClient::new(
            "https://example.com".to_string(),
            "super-secret-api-key".to_string(),
        );

        let debug_output = format!("{:?}", client);
        assert!(
            !debug_output.contains("super-secret-api-key"),
            "Debug must not leak api_key: {}",
            debug_output
        );
        assert!(debug_output.contains("***"));
        assert!(debug_output.contains("https://example.com"));
    }
}

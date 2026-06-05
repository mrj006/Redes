use std::time::{SystemTime, UNIX_EPOCH};

use axum::http::HeaderMap;

use crate::auth::cookie::extract_cookie;
use crate::jwt;
use crate::server::state::AppState;

/// Resultado de la fase de auth aplicada a un request entrante. El
/// handler traduce cada variante a una `Response` HTTP concreta.
pub enum AuthOutcome {
    /// Cliente autenticado correctamente. Procede al resto del pipeline.
    Authenticated,
    /// Credenciales inválidas o método no permitido por esta URL. → 401.
    Unauthorized,
    /// Sin credenciales y la URL permite user-pass (formulario UI). → 302.
    Redirect,
    /// Error de infraestructura (Node API caído sin fallback). → 503.
    ServerError(String),
}

/// Constantes de los valores del campo `auth` del UrlConfig. Hardcoded
/// porque vienen del API y son contrato. Si tu compañero cambia los
/// strings en Firestore, hay que actualizarlos acá también.
const AUTH_APIKEY: &str = "apikey";
const AUTH_USER_PASS: &str = "user-pass";

/// Aplica el flujo de autenticación al request entrante, restringiendo
/// los métodos a los listados en `allowed` (campo `auth` de la url rule
/// matcheada por el handler).
///
/// Comportamiento por combinación:
/// - cliente manda api-key + `apikey` en `allowed` → verify_api_key
/// - cliente manda api-key + `apikey` NO en `allowed` → Unauthorized
/// - cliente manda cookie/Bearer + `user-pass` en `allowed` → verify_session
/// - cliente manda cookie/Bearer + `user-pass` NO en `allowed` → Unauthorized
/// - cliente sin creds + `user-pass` en `allowed` → Redirect al UI
/// - cliente sin creds + solo `apikey` en `allowed` → Unauthorized
/// - `allowed` vacío → URL pública, devuelve Authenticated sin chequear
pub async fn run_auth(
    headers: &HeaderMap,
    domain_id: &str,
    allowed: &[String],
    state: &AppState,
) -> AuthOutcome {
    if allowed.is_empty() {
        return AuthOutcome::Authenticated;
    }

    let apikey_allowed = allowed.iter().any(|m| m == AUTH_APIKEY);
    let user_pass_allowed = allowed.iter().any(|m| m == AUTH_USER_PASS);

    // Camino 1: api-key
    if let Some(api_key_value) = headers.get("x-api-key").and_then(|v| v.to_str().ok()) {
        if !apikey_allowed {
            return AuthOutcome::Unauthorized;
        }
        return match state.client.verify_api_key(api_key_value, domain_id).await {
            Ok(true) => AuthOutcome::Authenticated,
            Ok(false) => AuthOutcome::Unauthorized,
            Err(error) => AuthOutcome::ServerError(error.to_string()),
        };
    }

    let now_secs = unix_now_secs();

    // Camino 2: cookie de sesión
    if let Some(session_value) = extract_cookie(headers, &state.session_cookie_name) {
        if !user_pass_allowed {
            return AuthOutcome::Unauthorized;
        }
        if jwt::is_expired(&session_value, now_secs) {
            return AuthOutcome::Redirect;
        }
        return match state.client.verify_session(&session_value, domain_id).await {
            Ok(true) => AuthOutcome::Authenticated,
            Ok(false) => AuthOutcome::Redirect,
            Err(error) => AuthOutcome::ServerError(error.to_string()),
        };
    }

    // Camino 3: Authorization: Bearer (curl-friendly, mismo cupo que cookie)
    if let Some(bearer) = headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
    {
        if !user_pass_allowed {
            return AuthOutcome::Unauthorized;
        }
        if jwt::is_expired(bearer, now_secs) {
            return AuthOutcome::Redirect;
        }
        return match state.client.verify_session(bearer, domain_id).await {
            Ok(true) => AuthOutcome::Authenticated,
            Ok(false) => AuthOutcome::Redirect,
            Err(error) => AuthOutcome::ServerError(error.to_string()),
        };
    }

    // Sin credenciales: si la URL acepta user-pass, redirect al UI.
    // Si solo acepta apikey, no hay formulario al que mandar → 401.
    if user_pass_allowed {
        AuthOutcome::Redirect
    } else {
        AuthOutcome::Unauthorized
    }
}

/// Devuelve el tiempo actual en segundos desde la epoch Unix.
fn unix_now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cache::DiskCache;
    use crate::domain_cache::DomainConfigCache;
    use crate::node_api::client::NodeApiClient;
    use crate::origin::OriginClient;
    use std::path::PathBuf;
    use std::sync::Arc;

    /// AppState con cliente apuntando a un host inalcanzable. Sirve para
    /// tests que NUNCA llaman al backend (rechazos puramente locales por
    /// método no permitido o URL pública).
    fn dummy_state() -> Arc<AppState> {
        let client = Arc::new(NodeApiClient::new(
            "http://127.0.0.1:1".to_string(),
            "fake-key".to_string(),
        ));
        let cache = Arc::new(DomainConfigCache::new(client.clone(), 60));
        let origin = Arc::new(OriginClient::new());
        let disk = Arc::new(DiskCache::new(PathBuf::from("/tmp/zc-auth-tests")));
        AppState::new(
            client,
            cache,
            origin,
            disk,
            "http://login.example".to_string(),
            "zonal_session".to_string(),
        )
    }

    fn headers_with(name: &'static str, value: &str) -> HeaderMap {
        let mut h = HeaderMap::new();
        h.insert(
            axum::http::HeaderName::from_static(name),
            value.parse().unwrap(),
        );
        h
    }

    #[tokio::test]
    async fn public_url_returns_authenticated_without_checks() {
        let state = dummy_state();
        let headers = HeaderMap::new();
        let allowed: Vec<String> = vec![];
        let outcome = run_auth(&headers, "wikitest", &allowed, &state).await;
        assert!(matches!(outcome, AuthOutcome::Authenticated));
    }

    #[tokio::test]
    async fn apikey_rejected_when_only_userpass_allowed() {
        let state = dummy_state();
        let headers = headers_with("x-api-key", "sk_anything");
        let allowed = vec!["user-pass".to_string()];
        let outcome = run_auth(&headers, "wikitest", &allowed, &state).await;
        assert!(matches!(outcome, AuthOutcome::Unauthorized));
    }

    #[tokio::test]
    async fn cookie_rejected_when_only_apikey_allowed() {
        let state = dummy_state();
        let headers = headers_with("cookie", "zonal_session=eyJhbGc.abc.xyz");
        let allowed = vec!["apikey".to_string()];
        let outcome = run_auth(&headers, "wikitest", &allowed, &state).await;
        assert!(matches!(outcome, AuthOutcome::Unauthorized));
    }

    #[tokio::test]
    async fn bearer_rejected_when_only_apikey_allowed() {
        let state = dummy_state();
        let headers = headers_with("authorization", "Bearer eyJhbGc.abc.xyz");
        let allowed = vec!["apikey".to_string()];
        let outcome = run_auth(&headers, "wikitest", &allowed, &state).await;
        assert!(matches!(outcome, AuthOutcome::Unauthorized));
    }

    #[tokio::test]
    async fn no_creds_with_user_pass_allowed_returns_redirect() {
        let state = dummy_state();
        let headers = HeaderMap::new();
        let allowed = vec!["user-pass".to_string()];
        let outcome = run_auth(&headers, "wikitest", &allowed, &state).await;
        assert!(matches!(outcome, AuthOutcome::Redirect));
    }

    #[tokio::test]
    async fn no_creds_with_only_apikey_allowed_returns_unauthorized() {
        // Sin formulario al que redirigir; el cliente debe presentar
        // api-key explícita.
        let state = dummy_state();
        let headers = HeaderMap::new();
        let allowed = vec!["apikey".to_string()];
        let outcome = run_auth(&headers, "wikitest", &allowed, &state).await;
        assert!(matches!(outcome, AuthOutcome::Unauthorized));
    }
}

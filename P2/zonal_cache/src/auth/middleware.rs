use axum::http::HeaderMap;

use crate::auth::cookie::extract_cookie;
use crate::server::state::AppState;

/// Resultado de la fase de auth aplicada a un request entrante.
///
/// Esta indirección permite que `run_auth` sea testeable como función
/// pura sin tipos de axum. El orquestador (handler) traduce cada
/// variante a una `Response` HTTP concreta.
pub enum AuthOutcome {
    /// Cliente autenticado correctamente. Procede al resto del pipeline.
    Authenticated,
    /// Credenciales presentes (api-key) pero inválidas. Layer 5 → 401.
    Unauthorized,
    /// Sin credenciales o sesión inválida. Layer 5 → 302 al UI.
    Redirect,
    /// Error de infraestructura (Node API caído sin fallback). Layer 5 → 503.
    ServerError(String),
}

/// Aplica el flujo de autenticación al request entrante. Tres caminos
/// con precedencia en este orden:
///
/// 1. `x-api-key` header presente → `NodeApiClient::verify_api_key`
/// 2. Cookie de sesión presente → `NodeApiClient::verify_session`
/// 3. `Authorization: Bearer <token>` → `NodeApiClient::verify_session`
///    (mantenido para tests con curl y para clientes API)
/// 4. ninguna de las anteriores → `Redirect` al UI
///
/// El orden importa: api-key es la vía explícita para clientes
/// programáticos; cookie es la vía para browsers; Bearer es el escape
/// hatch para herramientas como curl.
pub async fn run_auth(
    headers: &HeaderMap,
    domain_id: &str,
    state: &AppState,
) -> AuthOutcome {
    // Camino 1: api-key
    if let Some(api_key_value) = headers.get("x-api-key").and_then(|v| v.to_str().ok()) {
        return match state.client.verify_api_key(api_key_value, domain_id).await {
            Ok(true) => AuthOutcome::Authenticated,
            Ok(false) => AuthOutcome::Unauthorized,
            Err(error) => AuthOutcome::ServerError(error.to_string()),
        };
    }

    // Camino 2: cookie de sesión
    if let Some(session_value) = extract_cookie(headers, &state.session_cookie_name) {
        return match state.client.verify_session(&session_value, domain_id).await {
            Ok(true) => AuthOutcome::Authenticated,
            Ok(false) => AuthOutcome::Redirect,
            Err(error) => AuthOutcome::ServerError(error.to_string()),
        };
    }

    // Camino 3: Authorization: Bearer (curl-friendly)
    if let Some(bearer) = headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
    {
        return match state.client.verify_session(bearer, domain_id).await {
            Ok(true) => AuthOutcome::Authenticated,
            Ok(false) => AuthOutcome::Redirect,
            Err(error) => AuthOutcome::ServerError(error.to_string()),
        };
    }

    // Sin credenciales
    AuthOutcome::Redirect
}

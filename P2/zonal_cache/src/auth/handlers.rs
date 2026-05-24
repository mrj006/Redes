use std::sync::Arc;

use axum::body::Body;
use axum::extract::{Extension, Json, Query};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use serde::Deserialize;

use crate::auth::cookie::{build_clear_cookie, build_session_cookie};
use crate::error::{log_error, log_info};
use crate::server::state::AppState;

/// Payload del request a `/zc-login`. Sirve tanto para JSON body (POST)
/// como para query params (GET).
///
/// `return_to` es opcional: si el UI pone `?return_to=/wiki/Rust` al
/// hacer redirect al login, el Zonal Cache devuelve al cliente a esa
/// URL después de autenticar. Si no viene, redirect a "/" por default.
#[derive(Deserialize)]
pub struct LoginRequest {
    pub username: String,
    pub password: String,
    pub domain_id: String,
    pub return_to: Option<String>,
}

/// Handler GET `/zc-login?username=...&password=...&domain_id=...`.
///
/// Útil para tests rápidos vía browser con forms HTML que usan
/// `method="GET"` o para integraciones que no pueden mandar JSON body.
/// El handler comparte la lógica de autenticación con la versión POST
/// vía `perform_login`.
///
/// **Limitación**: el password viaja en la URL (logs del servidor lo
/// pueden capturar). Para uso real se prefiere el POST con JSON.
pub async fn zc_login_get(
    Extension(state): Extension<Arc<AppState>>,
    Query(payload): Query<LoginRequest>,
) -> Response {
    perform_login(state, payload).await
}

/// Handler POST `/zc-login` con JSON body.
///
/// Recibe `{username, password, domain_id, return_to?}`, llama a
/// `NodeApiClient::login`, emite el cookie de sesión y redirige.
pub async fn zc_login_post(
    Extension(state): Extension<Arc<AppState>>,
    Json(payload): Json<LoginRequest>,
) -> Response {
    perform_login(state, payload).await
}

/// Lógica compartida entre GET y POST de `/zc-login`:
/// 1. Llama al Node API para intercambiar credenciales por SessionToken.
/// 2. Construye un Set-Cookie con el JWT recibido.
/// 3. Devuelve 302 al `return_to` (o "/") con el Set-Cookie adjunto.
///
/// Errores:
/// - credenciales inválidas → 401
/// - Node API caído u otro problema → 503
async fn perform_login(state: Arc<AppState>, payload: LoginRequest) -> Response {
    let LoginRequest {
        username,
        password,
        domain_id,
        return_to,
    } = payload;

    log_info(format!("zc-login attempt for user '{}' on '{}'", username, domain_id));

    let token_result = state
        .client
        .login(&username, &password, &domain_id)
        .await;

    let session_token = match token_result {
        Ok(token) => token,
        Err(error) => {
            // El Node API responde 401 para credenciales inválidas;
            // nuestro cliente lo mapea a NodeApiUnreachableError con
            // mensaje "invalid credentials". Distinguimos en base al
            // mensaje para emitir 401 vs 503.
            let message = error.to_string();
            if message.contains("invalid credentials") {
                log_info(format!("zc-login rejected for user '{}'", username));
                return (StatusCode::UNAUTHORIZED, "invalid credentials").into_response();
            }
            log_error(Box::new(error));
            return (StatusCode::SERVICE_UNAVAILABLE, "auth backend unavailable")
                .into_response();
        }
    };

    let cookie_value = build_session_cookie(
        &state.session_cookie_name,
        &session_token.token,
        state.session_cookie_max_age_secs,
        state.session_cookie_secure,
    );

    let location = return_to.as_deref().unwrap_or("/");

    log_info(format!("zc-login success for '{}', redirect to '{}'", username, location));

    Response::builder()
        .status(StatusCode::FOUND)
        .header("Set-Cookie", cookie_value)
        .header("Location", location)
        .body(Body::empty())
        .unwrap_or_else(|_| {
            (StatusCode::INTERNAL_SERVER_ERROR, "login response build failed")
                .into_response()
        })
}

/// Handler `/zc-logout` (GET o POST). Borra la cookie de sesión y
/// redirige al UI de login.
///
/// No llama al Node API: el JWT permanece técnicamente válido por su
/// TTL (1h por design del Node API), pero al borrar la cookie del
/// browser el cliente pierde acceso. Para revocación realmente
/// instantánea, el Node API tendría que mantener una lista de tokens
/// revocados; por ahora confiamos en que el cliente borre la cookie y
/// que la sesión expire vía TTL.
pub async fn zc_logout(Extension(state): Extension<Arc<AppState>>) -> Response {
    let clear_cookie = build_clear_cookie(&state.session_cookie_name, state.session_cookie_secure);
    log_info("zc-logout: clearing session cookie".to_string());

    Response::builder()
        .status(StatusCode::FOUND)
        .header("Set-Cookie", clear_cookie)
        .header("Location", &state.ui_login_url)
        .body(Body::empty())
        .unwrap_or_else(|_| {
            (StatusCode::INTERNAL_SERVER_ERROR, "logout response build failed")
                .into_response()
        })
}

use std::sync::Arc;

use crate::domain_cache::DomainConfigCache;
use crate::node_api::client::NodeApiClient;

/// Estado compartido por todos los handlers HTTP de Layer 5.
///
/// Se construye una sola vez en `main`, se envuelve en `Arc` y se
/// inyecta en cada request vía el extractor `Extension` de axum. Los
/// handlers clonan el `Arc` (barato, solo bumpea un contador) y leen
/// los campos según necesiten.
///
/// `client` y `cache` ya son `Arc` internamente: el primero porque el
/// cache también lo comparte, el segundo porque el handler accede a
/// él en cada request concurrente.
pub struct AppState {
    /// Cliente HTTPS hacia el Node.js API. Layer 5 lo usa para auth
    /// (verify_api_key, verify_session, login). El cache también
    /// sostiene su propio Arc al mismo cliente.
    pub client: Arc<NodeApiClient>,

    /// Cache de config en memoria con TTL.
    pub cache: Arc<DomainConfigCache>,

    /// URL del UI para emitir redirects 302 cuando un cliente llega
    /// sin credenciales o con sesión inválida.
    pub ui_login_url: String,

    /// Nombre del cookie HTTP que transporta el JWT de sesión. Default
    /// `"zonal_session"`. Configurable vía env `SESSION_COOKIE_NAME`.
    pub session_cookie_name: String,

    /// Vida útil del cookie de sesión en segundos. Default 3600 (1h),
    /// que matchea el TTL del JWT que emite el Node API. Configurable
    /// vía env `SESSION_COOKIE_MAX_AGE_SECS`.
    pub session_cookie_max_age_secs: i64,

    /// Si `true`, el cookie incluye el flag `Secure`: el browser solo
    /// lo manda sobre HTTPS. En dev sobre HTTP debe ser `false`; en
    /// prod tras Layer 8 (HTTPS termination) debe ser `true`.
    /// Configurable vía env `SESSION_COOKIE_SECURE`.
    pub session_cookie_secure: bool,
}

impl AppState {
    /// Construye el estado y lo envuelve en `Arc`.
    pub fn new(
        client: Arc<NodeApiClient>,
        cache: Arc<DomainConfigCache>,
        ui_login_url: String,
        session_cookie_name: String,
        session_cookie_max_age_secs: i64,
        session_cookie_secure: bool,
    ) -> Arc<Self> {
        Arc::new(Self {
            client,
            cache,
            ui_login_url,
            session_cookie_name,
            session_cookie_max_age_secs,
            session_cookie_secure,
        })
    }
}

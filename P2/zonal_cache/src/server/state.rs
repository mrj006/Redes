use std::sync::Arc;

use crate::domain_cache::DomainConfigCache;
use crate::node_api::client::NodeApiClient;
use crate::origin::OriginClient;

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

    /// Cliente HTTP hacia los servidores origen, compartido entre
    /// requests para reusar el pool de conexiones TCP/TLS y aplicar
    /// timeouts uniformes.
    pub origin_client: Arc<OriginClient>,

    /// URL del UI para emitir redirects 302 cuando un cliente llega
    /// sin credenciales o con sesión inválida.
    pub ui_login_url: String,

    /// Nombre del cookie HTTP que transporta el JWT de sesión, para
    /// que el middleware sepa de qué cookie LEER el token entrante.
    /// El cache no setea ni borra cookies (eso lo hace el UI). Default
    /// `"zonal_session"`. Configurable vía env `SESSION_COOKIE_NAME`.
    pub session_cookie_name: String,
}

impl AppState {
    /// Construye el estado y lo envuelve en `Arc`.
    pub fn new(
        client: Arc<NodeApiClient>,
        cache: Arc<DomainConfigCache>,
        origin_client: Arc<OriginClient>,
        ui_login_url: String,
        session_cookie_name: String,
    ) -> Arc<Self> {
        Arc::new(Self {
            client,
            cache,
            origin_client,
            ui_login_url,
            session_cookie_name,
        })
    }
}

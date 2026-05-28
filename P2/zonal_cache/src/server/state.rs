use std::sync::Arc;

use crate::cache::DiskCache;
use crate::domain_cache::DomainConfigCache;
use crate::node_api::client::NodeApiClient;
use crate::origin::OriginClient;

/// Estado compartido por todos los handlers HTTP de Layer 5.
///
/// Se construye una sola vez en `main`, se envuelve en `Arc` y se
/// inyecta en cada request vía el extractor `Extension` de axum. Los
/// handlers clonan el `Arc` externo (barato, solo bumpea un contador) y
/// leen los campos según necesiten.
///
/// Sharing model — `client` aparece "dos veces" (acá y dentro de
/// `DomainConfigCache`) pero es el MISMO objeto: un único
/// `NodeApiClient` envuelto en `Arc`, con dos handles compartidos. El
/// `Arc` se construye en `main` y se clona al pasarlo al cache; ambos
/// punteros refieren al mismo pool de conexiones HTTP/TLS y al mismo
/// estado interno. No hay duplicación de objeto, solo de refcount.
pub struct AppState {
    /// Cliente HTTPS hacia el Node.js API. Lo usa el middleware de auth
    /// (`verify_api_key`, `verify_session`). El cache (`self.cache`)
    /// sostiene un clone del MISMO `Arc`, no un objeto separado.
    pub client: Arc<NodeApiClient>,

    /// Cache en memoria de configuraciones de dominio con TTL. Su
    /// implementación sostiene un clone del Arc de `self.client` para
    /// poder hacer fetch cuando hay miss.
    pub cache: Arc<DomainConfigCache>,

    /// Cliente HTTP hacia los servidores origen. Pool compartido entre
    /// requests, con `connect_timeout` y `timeout` uniformes para
    /// evitar que un origen lento cuelgue handlers indefinidamente.
    pub origin_client: Arc<OriginClient>,

    /// Cache de disco (Layer 7). Mantiene los buckets por dominio y
    /// hace HIT/MISS contra el filesystem bajo `CACHE_ROOT_PATH`.
    pub disk_cache: Arc<DiskCache>,

    /// URL del UI para emitir redirects 302 cuando un cliente llega sin
    /// credenciales o con sesión inválida. El login y el logout son
    /// del UI; el cache solo redirige al form externo.
    pub ui_login_url: String,

    /// Nombre del cookie HTTP del que el middleware LEE el JWT entrante.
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
        disk_cache: Arc<DiskCache>,
        ui_login_url: String,
        session_cookie_name: String,
    ) -> Arc<Self> {
        Arc::new(Self {
            client,
            cache,
            origin_client,
            disk_cache,
            ui_login_url,
            session_cookie_name,
        })
    }
}

use serde::Deserialize;

use crate::models::url_config::UrlConfig;

/// Configuración completa de un dominio. Se deserializa de la respuesta
/// JSON de `GET /api/cache/domains/:domain_id/config`.
///
/// La cuota de disco y los métodos de auth viven por-URL, no por
/// dominio (cada `UrlConfig` los lleva). El Node API ya no envía
/// `max_size_mb` al nivel domain.
#[derive(Clone, Debug, Deserialize, PartialEq)]
pub struct DomainConfig {
    /// ID único del dominio en Firestore. Coincide con el `:domain_id`
    /// del path del endpoint que devolvió esta config.
    pub domain_id: String,

    /// Hostname del dominio (ej. `"apache.local"`). El cache lo usa
    /// para logging y como hint visual; el matcheo del Host entrante
    /// se hace con el slug que produce `extract_domain_id`, no con
    /// este campo.
    pub name: String,

    /// Reglas de URL del dominio. Cada una trae su `pattern`,
    /// `ttl_secs`, `policy`, `extensions`, `max_size_mb` y `auth`.
    /// Layer 2 (`pattern::matcher::find_best_match`) elige la mejor por
    /// request.
    pub urls: Vec<UrlConfig>,
}

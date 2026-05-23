use serde::Deserialize;

use crate::models::url_config::UrlConfig;

/// Configuración completa de un dominio en el cache. Se deserializa
/// directamente de la respuesta JSON del endpoint
/// `GET /api/cache/domains/:domain_id/config` del Node.js API.
///
/// Layer 2 (`pattern::matcher::find_best_match`) consume el campo
/// `urls`. Layer 7 (cache de disco, futuro) consume `max_size_mb`
/// como cuota del bucket de este dominio. El `domain_id` se incluye
/// para facilitar logging y para que el caller pueda confirmar que la
/// respuesta corresponde al dominio que pidió.
///
/// El Node.js API NO devuelve un campo `api_keys`: la validación de
/// api keys de clientes se delega vía `verify_api_key` y no se
/// almacena nada localmente.
#[derive(Clone, Debug, Deserialize, PartialEq)]
pub struct DomainConfig {
    /// ID único del dominio en Firestore. Coincide con el path param
    /// `:domain_id` del endpoint que devolvió esta config.
    pub domain_id: String,

    /// Hostname del dominio (ej. `"apache.local"`). Usado para
    /// matching de la cabecera `Host` de requests entrantes.
    pub name: String,

    /// Cuota máxima de disco para el bucket de este dominio, en
    /// megabytes. Layer 7 dispara eviction cuando el tamaño total
    /// excede este valor.
    pub max_size_mb: u64,

    /// Lista de reglas de URL para este dominio. Cada regla define
    /// un patrón, un TTL, una política de reemplazo y las
    /// extensiones que cubre. Layer 2 escoge la mejor regla por
    /// request via `find_best_match`.
    pub urls: Vec<UrlConfig>,
}

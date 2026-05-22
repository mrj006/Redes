use serde::Deserialize;

/// Configuración de una URL dentro de un dominio.
///
/// Modela el contrato del Node.js API para una URL dentro de un dominio.
/// Cada elemento del array `urls[]` que devuelve el endpoint
/// `GET /domains/:id/config` se deserializa a esta struct.
///
/// El campo `policy` se mantiene como `String` durante Layer 2. Layer 3
/// introducirá un enum `Policy { LRU, LFU, FIFO, MRU, RANDOM }` y migrará
/// este campo a ese tipo tipado.
#[derive(Clone, Debug, Deserialize, PartialEq)]
pub struct UrlConfig {
    /// Identificador único de la regla dentro del dominio.
    /// Generado por la UI al crear la regla. El JSON del Node.js API usa
    /// la clave `url_id`; mantenemos `id` en Rust por concisión.
    #[serde(rename = "url_id")]
    pub id: String,

    /// Patrón de match de URL. Acepta `*` solo al inicio y/o al final
    /// (ej: `apache.local/*`, `*.foo.com`, `*api*`, `apache.local/index.html`).
    /// El matcher de URLs usa este campo para escoger la regla más específica.
    pub pattern: String,

    /// Tiempo de vida (en segundos) del contenido cacheado que matchea
    /// esta URL. Usado por el cache de disco en Layer 7.
    pub ttl_secs: u32,

    /// Política de reemplazo aplicada cuando el bucket del dominio
    /// excede `max_size_mb` y entra un archivo que matchea esta URL.
    /// Valores válidos: `"LRU"`, `"LFU"`, `"FIFO"`, `"MRU"`, `"RANDOM"`.
    pub policy: String,

    /// Lista de extensiones de archivo que esta regla cubre (sin punto).
    /// Ejemplo: `["html", "css", "js"]`. Si la URL hace match pero la
    /// extensión del archivo no está acá, Layer 5 decidirá pass-through
    /// o 404 (decisión pendiente con el equipo).
    pub extensions: Vec<String>,
}

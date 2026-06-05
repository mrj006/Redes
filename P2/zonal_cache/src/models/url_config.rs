use serde::Deserialize;

/// Configuración de una URL dentro de un dominio. Cada elemento del
/// array `urls[]` que devuelve `GET /api/cache/domains/:id/config` se
/// deserializa a esta struct.
///
/// `max_size_mb` y `auth` viven por-URL (no por dominio): cada regla
/// tiene su propia cuota de disco y su lista de métodos de auth
/// permitidos. Eso refleja la spec del enunciado.
#[derive(Clone, Debug, Deserialize, PartialEq)]
pub struct UrlConfig {
    /// Identificador único de la regla dentro del dominio. El JSON del
    /// Node.js API usa la clave `url_id`; en Rust queda `id`.
    #[serde(rename = "url_id")]
    pub id: String,

    /// URL completa del origen con wildcard `*` al inicio y/o final
    /// (ej. `http://example.com/*`). El matcher saca el origen del
    /// scheme+host y matchea el path entrante contra el path-component.
    pub pattern: String,

    /// Tiempo de vida (en segundos) del contenido cacheado que matchea
    /// esta URL.
    pub ttl_secs: u32,

    /// Política de reemplazo cuando el bucket de esta URL excede su
    /// `max_size_mb`. Valores válidos: `"LRU"`, `"LFU"`, `"FIFO"`,
    /// `"MRU"`, `"Random"`.
    pub policy: String,

    /// Lista de extensiones de archivo cubiertas por esta regla, sin
    /// punto (ej. `["html", "css", "js"]`).
    pub extensions: Vec<String>,

    /// Cuota máxima de disco en megabytes para esta regla. Cada URL
    /// tiene su propio bucket independiente; cuando esta entrada se
    /// llena, dispara eviction según `policy` solo sobre las entries
    /// de esta misma URL, sin afectar otras URLs del mismo dominio.
    pub max_size_mb: u64,

    /// Métodos de autenticación permitidos para esta URL. Valores
    /// reconocidos: `"apikey"`, `"user-pass"`. Lista vacía = URL
    /// pública (sin auth). Si el campo falta en el JSON viejo,
    /// `default_auth` rellena con ambos métodos para back-compat.
    #[serde(default = "default_auth")]
    pub auth: Vec<String>,
}

/// Default serde del campo `auth`: si un doc viejo no trae el campo,
/// se asumen ambos métodos permitidos. Permite migrar Firestore
/// gradualmente sin romper requests al cache.
fn default_auth() -> Vec<String> {
    vec!["apikey".to_string(), "user-pass".to_string()]
}

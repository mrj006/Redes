use std::collections::HashMap;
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

    /// Mapa de host → URL base del origen al que se reenvía la request
    /// en cache MISS. Parseado en `main` desde la variable de entorno
    /// `ORIGIN_MAP`.
    pub origin_map: HashMap<String, String>,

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
        origin_map: HashMap<String, String>,
        session_cookie_name: String,
        session_cookie_max_age_secs: i64,
        session_cookie_secure: bool,
    ) -> Arc<Self> {
        Arc::new(Self {
            client,
            cache,
            ui_login_url,
            origin_map,
            session_cookie_name,
            session_cookie_max_age_secs,
            session_cookie_secure,
        })
    }
}

/// Parsea el formato `"host1=url1,host2=url2"` a un HashMap.
///
/// Entradas vacías o malformadas se ignoran silenciosamente; un valor
/// completamente vacío devuelve un mapa vacío. Sin error porque queremos
/// boot resiliente: si el operador olvida configurar ORIGIN_MAP, el
/// proceso arranca y devuelve 502 a las requests, en vez de no arrancar.
pub fn parse_origin_map(raw: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for entry in raw.split(',') {
        let entry = entry.trim();
        if entry.is_empty() {
            continue;
        }
        if let Some((host, url)) = entry.split_once('=') {
            let host = host.trim();
            let url = url.trim();
            if !host.is_empty() && !url.is_empty() {
                map.insert(host.to_string(), url.to_string());
            }
        }
    }
    map
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_single_entry() {
        let map = parse_origin_map("apache.local=http://apache-internal");
        assert_eq!(map.len(), 1);
        assert_eq!(
            map.get("apache.local").map(String::as_str),
            Some("http://apache-internal")
        );
    }

    #[test]
    fn parses_multiple_entries() {
        let map = parse_origin_map(
            "apache.local=http://apache-internal,wikipedia.org=https://en.wikipedia.org",
        );
        assert_eq!(map.len(), 2);
        assert_eq!(
            map.get("wikipedia.org").map(String::as_str),
            Some("https://en.wikipedia.org")
        );
    }

    #[test]
    fn empty_string_yields_empty_map() {
        let map = parse_origin_map("");
        assert!(map.is_empty());
    }

    #[test]
    fn ignores_malformed_entries() {
        let map = parse_origin_map("ok=http://x,nokey,=novalue,name=,empty=,b=http://y");
        assert_eq!(map.len(), 2);
        assert!(map.contains_key("ok"));
        assert!(map.contains_key("b"));
    }

    #[test]
    fn trims_whitespace() {
        let map = parse_origin_map("  apache.local  =  http://apache-internal  ");
        assert_eq!(
            map.get("apache.local").map(String::as_str),
            Some("http://apache-internal")
        );
    }
}

use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};

use parking_lot::RwLock;

use crate::error::backend_error::BackendError;
use crate::error::log_info;
use crate::models::domain_config::DomainConfig;
use crate::node_api::client::NodeApiClient;

/// Cache en memoria de configuraciones de dominio.
///
/// Envuelve un `NodeApiClient` y agrega TTL local sobre el método
/// `fetch_domain_config`. Los demás métodos del cliente (auth flows) NO
/// se cachean: se llaman directamente sobre el cliente porque su
/// validez puede cambiar en cualquier momento y queremos logout
/// instantáneo (decisión de diseño previa).
///
/// Concurrencia: usa `parking_lot::RwLock` para que muchas tareas
/// puedan leer el HashMap simultáneamente. Solo los miss/refresh toman
/// write lock. Crítico: el lock NUNCA se sostiene cruzando un `.await`
/// para evitar deadlocks.
pub struct DomainConfigCache {
    /// Cliente HTTPS que se usa cuando hay miss o entrada stale.
    /// Se guarda dentro de un `Arc` para que Layer 5 pueda compartir
    /// la misma instancia entre el cache y el handler que llama a los
    /// métodos de auth (`verify_api_key`, `login`, `verify_session`)
    /// directamente, sin construir un segundo pool de conexiones.
    client: Arc<NodeApiClient>,

    /// Tiempo de vida (en `Duration`) de cada entrada cacheada.
    /// Construido en `new()` a partir del valor `CONFIG_TTL_SECS` que
    /// Layer 1 lee del entorno.
    ttl: Duration,

    /// Estado interno: mapa de `domain_id` → entrada cacheada con su
    /// timestamp de fetch. Wrapped en RwLock para concurrencia.
    inner: RwLock<HashMap<String, CachedEntry>>,
}

/// Entrada individual del cache: la config + cuándo se obtuvo.
struct CachedEntry {
    /// La configuración deserializada del Node API.
    config: DomainConfig,

    /// Momento en que se almacenó (monotónico, vía `Instant::now()`).
    /// Usado para calcular si la entrada sigue siendo fresca contra el
    /// TTL.
    fetched_at: Instant,
}

impl DomainConfigCache {
    /// Crea un cache nuevo sobre el cliente dado. El parámetro
    /// `ttl_secs` debería venir de la variable de entorno
    /// `CONFIG_TTL_SECS` (default 60 si no está definida).
    pub fn new(client: Arc<NodeApiClient>, ttl_secs: u64) -> Self {
        Self {
            client,
            ttl: Duration::from_secs(ttl_secs),
            inner: RwLock::new(HashMap::new()),
        }
    }

    /// Devuelve la configuración del dominio. Si hay una entrada
    /// fresca en el cache, la devuelve clonada. Si no, llama al Node
    /// API, almacena el resultado y lo devuelve.
    ///
    /// Si el Node API falla y existe una entrada stale (vieja) en el
    /// cache, se sirve la stale como fallback para degradación
    /// graciosa, y se loggea el incidente. Si no hay stale tampoco,
    /// se propaga el error del cliente.
    pub async fn get_or_fetch(
        &self,
        domain_id: &str,
    ) -> Result<DomainConfig, BackendError> {
        // Fase 1: lectura optimista. Read lock, chequear si la entrada
        // existe y sigue fresca. Si sí, devolver clon y soltar el lock.
        {
            let map = self.inner.read();
            if let Some(entry) = map.get(domain_id) {
                if entry.fetched_at.elapsed() < self.ttl {
                    return Ok(entry.config.clone());
                }
            }
        } // read lock se libera acá, antes del .await

        // Fase 2: miss o stale. Llamar al cliente.
        match self.client.fetch_domain_config(domain_id).await {
            Ok(fresh) => {
                // Insertar en el cache con timestamp fresco. Write lock
                // toma exclusivamente el mapa por una operación O(1).
                let mut map = self.inner.write();
                map.insert(
                    domain_id.to_string(),
                    CachedEntry {
                        config: fresh.clone(),
                        fetched_at: Instant::now(),
                    },
                );
                Ok(fresh)
            }
            Err(BackendError::Unreachable(detail)) => {
                // Node API caído o 5xx. Si tenemos una entrada stale, la
                // servimos como mejor esfuerzo (degradación graciosa).
                let map = self.inner.read();
                if let Some(entry) = map.get(domain_id) {
                    log_info(format!(
                        "serving stale config for {} (Node API unreachable: {})",
                        domain_id, detail
                    ));
                    return Ok(entry.config.clone());
                }
                Err(BackendError::Unreachable(detail))
            }
            Err(BackendError::DomainNotFound(domain)) => {
                // El Node API confirmó que el dominio NO existe. Si
                // teníamos una entrada vieja, la evictamos: servir caché
                // de un dominio borrado es incorrecto.
                self.inner.write().remove(domain_id);
                Err(BackendError::DomainNotFound(domain))
            }
        }
    }

    /// Borra la entrada de un dominio del cache. Usado para tests y,
    /// en el futuro, para invalidación explícita si el Node API
    /// agregara webhooks de "config cambió".
    pub fn invalidate(&self, domain_id: &str) {
        self.inner.write().remove(domain_id);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Helper: construye un cache cuyo cliente apunta a un servidor
    /// mockito. Devuelve (cache, server, mock-ref-no-needed).
    fn build_cache_with_mock_url(base_url: String, ttl_secs: u64) -> DomainConfigCache {
        let client = Arc::new(NodeApiClient::new(base_url, "server-key".to_string()));
        DomainConfigCache::new(client, ttl_secs)
    }

    /// JSON body para los mocks. Una sola URL adentro.
    fn sample_config_json(domain_id: &str) -> String {
        format!(
            r#"{{
                "domain_id": "{}",
                "name": "{}.local",
                "max_size_mb": 30,
                "urls": [
                    {{"url_id": "u1", "pattern": "{}.local/*", "ttl_secs": 60, "policy": "LRU", "extensions": ["html"]}}
                ]
            }}"#,
            domain_id, domain_id, domain_id
        )
    }

    #[tokio::test]
    async fn first_call_hits_node_api() {
        let mut server = mockito::Server::new_async().await;
        let mock = server
            .mock("GET", "/api/cache/domains/apache/config")
            .with_status(200)
            .with_body(sample_config_json("apache"))
            .expect(1)
            .create_async()
            .await;

        let cache = build_cache_with_mock_url(server.url(), 60);
        let config = cache.get_or_fetch("apache").await.unwrap();

        assert_eq!(config.domain_id, "apache");
        mock.assert_async().await;
    }

    #[tokio::test]
    async fn second_call_within_ttl_uses_cache() {
        let mut server = mockito::Server::new_async().await;
        let mock = server
            .mock("GET", "/api/cache/domains/apache/config")
            .with_status(200)
            .with_body(sample_config_json("apache"))
            .expect(1) // Solo una llamada real, la segunda debe ser HIT
            .create_async()
            .await;

        let cache = build_cache_with_mock_url(server.url(), 60);

        let first = cache.get_or_fetch("apache").await.unwrap();
        let second = cache.get_or_fetch("apache").await.unwrap();

        assert_eq!(first.domain_id, second.domain_id);
        mock.assert_async().await; // se cumple .expect(1)
    }

    #[tokio::test]
    async fn call_after_ttl_refetches() {
        let mut server = mockito::Server::new_async().await;
        let mock = server
            .mock("GET", "/api/cache/domains/apache/config")
            .with_status(200)
            .with_body(sample_config_json("apache"))
            .expect(2) // Dos llamadas reales: inicial + después de TTL
            .create_async()
            .await;

        // TTL = 0s para forzar que la segunda llamada vea la entrada como stale.
        let cache = build_cache_with_mock_url(server.url(), 0);

        cache.get_or_fetch("apache").await.unwrap();
        // Pequeña pausa para que el timestamp envejezca medible.
        tokio::time::sleep(Duration::from_millis(5)).await;
        cache.get_or_fetch("apache").await.unwrap();

        mock.assert_async().await;
    }

    #[tokio::test]
    async fn serves_stale_on_node_api_failure() {
        let mut server = mockito::Server::new_async().await;

        // Primer mock: éxito. Solo responde al primer GET.
        let success_mock = server
            .mock("GET", "/api/cache/domains/apache/config")
            .with_status(200)
            .with_body(sample_config_json("apache"))
            .expect(1)
            .create_async()
            .await;

        // TTL = 0s para forzar refetch en la segunda llamada.
        let cache = build_cache_with_mock_url(server.url(), 0);

        // Primera: éxito, llena el cache.
        cache.get_or_fetch("apache").await.unwrap();
        success_mock.assert_async().await;

        // Reemplazar el mock por uno que devuelve 500.
        let failure_mock = server
            .mock("GET", "/api/cache/domains/apache/config")
            .with_status(500)
            .with_body("oops")
            .create_async()
            .await;

        tokio::time::sleep(Duration::from_millis(5)).await;

        // Segunda llamada: el Node API responde 500. Debería devolver
        // la entrada stale del cache.
        let result = cache.get_or_fetch("apache").await.unwrap();
        assert_eq!(result.domain_id, "apache");
        failure_mock.assert_async().await;
    }

    #[tokio::test]
    async fn propagates_error_when_no_stale_entry() {
        let mut server = mockito::Server::new_async().await;
        let mock = server
            .mock("GET", "/api/cache/domains/missing/config")
            .with_status(500)
            .with_body("oops")
            .create_async()
            .await;

        let cache = build_cache_with_mock_url(server.url(), 60);
        let result = cache.get_or_fetch("missing").await;

        assert!(result.is_err());
        mock.assert_async().await;
    }

    #[tokio::test]
    async fn invalidate_forces_refetch_within_ttl() {
        let mut server = mockito::Server::new_async().await;
        let mock = server
            .mock("GET", "/api/cache/domains/apache/config")
            .with_status(200)
            .with_body(sample_config_json("apache"))
            .expect(2) // initial + post-invalidate refetch
            .create_async()
            .await;

        let cache = build_cache_with_mock_url(server.url(), 3600); // TTL largo

        cache.get_or_fetch("apache").await.unwrap();
        cache.invalidate("apache");
        cache.get_or_fetch("apache").await.unwrap();

        mock.assert_async().await;
    }

    #[tokio::test]
    async fn different_domains_cached_independently() {
        let mut server = mockito::Server::new_async().await;
        let apache_mock = server
            .mock("GET", "/api/cache/domains/apache/config")
            .with_status(200)
            .with_body(sample_config_json("apache"))
            .expect(1)
            .create_async()
            .await;
        let java_mock = server
            .mock("GET", "/api/cache/domains/java-api/config")
            .with_status(200)
            .with_body(sample_config_json("java-api"))
            .expect(1)
            .create_async()
            .await;

        let cache = build_cache_with_mock_url(server.url(), 60);

        let apache = cache.get_or_fetch("apache").await.unwrap();
        let java = cache.get_or_fetch("java-api").await.unwrap();

        assert_eq!(apache.domain_id, "apache");
        assert_eq!(java.domain_id, "java-api");

        // Segunda llamada a cada dominio: ambas deben ser HIT (sin .expect(2))
        cache.get_or_fetch("apache").await.unwrap();
        cache.get_or_fetch("java-api").await.unwrap();

        apache_mock.assert_async().await;
        java_mock.assert_async().await;
    }

    #[tokio::test]
    async fn propagates_domain_not_found_and_evicts_stale() {
        let mut server = mockito::Server::new_async().await;

        // Llenamos el cache con un 200 inicial.
        let success_mock = server
            .mock("GET", "/api/cache/domains/gone/config")
            .with_status(200)
            .with_body(sample_config_json("gone"))
            .expect(1)
            .create_async()
            .await;

        let cache = build_cache_with_mock_url(server.url(), 0);
        cache.get_or_fetch("gone").await.unwrap();
        success_mock.assert_async().await;

        tokio::time::sleep(Duration::from_millis(5)).await;

        // Ahora el Node API responde 404: el dominio fue borrado.
        let not_found_mock = server
            .mock("GET", "/api/cache/domains/gone/config")
            .with_status(404)
            .with_body(r#"{"error":"not found"}"#)
            .create_async()
            .await;

        let result = cache.get_or_fetch("gone").await;
        assert!(
            matches!(result, Err(BackendError::DomainNotFound(_))),
            "DomainNotFound debe propagarse aun con stale entry; got {:?}",
            result
        );
        not_found_mock.assert_async().await;

        // La entrada stale debe haberse evictado: si el Node API ahora
        // responde 200, la siguiente llamada debe pegarle de nuevo (no
        // servir lo evictado).
        let refetch_mock = server
            .mock("GET", "/api/cache/domains/gone/config")
            .with_status(200)
            .with_body(sample_config_json("gone"))
            .expect(1)
            .create_async()
            .await;

        cache.get_or_fetch("gone").await.unwrap();
        refetch_mock.assert_async().await;
    }
}

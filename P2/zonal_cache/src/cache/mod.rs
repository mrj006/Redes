//! Módulo `cache`: cache de disco con eviction por política (Layer 7).
//!
//! - `keys`   — derivación de la key (sha256) + ruta en disco.
//! - `disk`   — I/O del body + meta sidecar JSON.
//! - `bucket` — índice en memoria por dominio + dispatch a la política.
//!
//! El facade público es `DiskCache`. El handler lo consulta para HIT/MISS
//! y para almacenar después del fetch al origen.

pub mod bucket;
pub mod disk;
pub mod keys;

use std::collections::HashMap;
use std::path::PathBuf;

use parking_lot::Mutex;

use crate::cache::bucket::Bucket;
use crate::cache::disk::EntryMeta;
use crate::error::log_info;

/// Resultado de un lookup en el cache. `Hit` viene con la entrada lista
/// para servir (meta + bytes). `Miss` significa "no estaba o estaba
/// vencida y se descartó".
pub enum LookupOutcome {
    Hit(EntryMeta, Vec<u8>),
    Miss,
}

/// Cache de disco que coordina los buckets por dominio.
///
/// El path raíz viene de `CACHE_ROOT_PATH` del env. Los buckets se crean
/// perezosamente al primer acceso a cada dominio (no hay boot scan
/// agresivo); cuando se crea uno nuevo, la política y la cuota salen del
/// `DomainConfig` que disparó la creación.
pub struct DiskCache {
    root: PathBuf,
    buckets: Mutex<HashMap<String, Mutex<Bucket>>>,
}

impl DiskCache {
    pub fn new(root: PathBuf) -> Self {
        Self {
            root,
            buckets: Mutex::new(HashMap::new()),
        }
    }

    /// Busca una entrada en disco. Si existe y está fresca (no excedió
    /// `ttl_secs` desde su `created_at`), devuelve `Hit`. Si está
    /// vencida, la borra del disco + bucket y devuelve `Miss`. Si no
    /// existe, devuelve `Miss` sin más.
    pub async fn lookup(
        &self,
        domain_id: &str,
        key: &str,
        ttl_secs: u64,
        now_secs: u64,
    ) -> LookupOutcome {
        let read_result = disk::read(&self.root, domain_id, key).await;
        let entry = match read_result {
            Ok(Some(entry)) => entry,
            Ok(None) => return LookupOutcome::Miss,
            Err(error) => {
                log_info(format!(
                    "cache lookup error for {} {}: {}",
                    domain_id, key, error
                ));
                return LookupOutcome::Miss;
            }
        };

        let (meta, body) = entry;
        let age = now_secs.saturating_sub(meta.created_at);
        if age >= ttl_secs {
            log_info(format!(
                "stale cache entry {} {} (age={}s, ttl={}s); evicting",
                domain_id, key, age, ttl_secs
            ));
            let _ = disk::remove(&self.root, domain_id, key).await;
            self.remove_from_bucket(domain_id, key);
            return LookupOutcome::Miss;
        }

        self.touch_bucket(domain_id, key);
        LookupOutcome::Hit(meta, body)
    }

    /// Almacena una entrada en disco e indexa en el bucket del dominio.
    /// Si la inserción excede la cuota del bucket, se evictan las
    /// víctimas (que también se borran del disco).
    pub async fn store(
        &self,
        domain_id: &str,
        key: &str,
        body: Vec<u8>,
        meta: EntryMeta,
        max_size_mb: u64,
        policy_name: &str,
    ) -> std::io::Result<()> {
        disk::write(&self.root, domain_id, key, &body, &meta).await?;

        let victims = self.insert_into_bucket(domain_id, key.to_string(), meta.size_bytes, max_size_mb, policy_name);
        for victim in victims {
            log_info(format!("evicting {} {} (over quota)", domain_id, victim));
            let _ = disk::remove(&self.root, domain_id, &victim).await;
        }
        Ok(())
    }

    fn touch_bucket(&self, domain_id: &str, key: &str) {
        let buckets = self.buckets.lock();
        if let Some(bucket_mutex) = buckets.get(domain_id) {
            bucket_mutex.lock().record_access(key);
        }
    }

    fn remove_from_bucket(&self, domain_id: &str, key: &str) {
        let buckets = self.buckets.lock();
        if let Some(bucket_mutex) = buckets.get(domain_id) {
            bucket_mutex.lock().remove(key);
        }
    }

    fn insert_into_bucket(
        &self,
        domain_id: &str,
        key: String,
        size_bytes: u64,
        max_size_mb: u64,
        policy_name: &str,
    ) -> Vec<String> {
        let mut buckets = self.buckets.lock();
        let bucket_mutex = buckets.entry(domain_id.to_string()).or_insert_with(|| {
            let bucket = Bucket::new(max_size_mb, policy_name).unwrap_or_else(|error| {
                log_info(format!(
                    "invalid policy '{}' for domain {}, falling back to FIFO: {}",
                    policy_name, domain_id, error
                ));
                Bucket::new(max_size_mb, "FIFO").expect("FIFO must be valid")
            });
            Mutex::new(bucket)
        });
        bucket_mutex.lock().insert(key, size_bytes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cache::disk::EntryMeta;

    fn make_meta(size: u64) -> EntryMeta {
        EntryMeta {
            url: "http://example.com/".to_string(),
            created_at: 1000,
            size_bytes: size,
            extension: "html".to_string(),
            status: 200,
            content_type: Some("text/html".to_string()),
        }
    }

    #[tokio::test]
    async fn miss_when_nothing_stored() {
        let tmp = tempfile::tempdir().unwrap();
        let cache = DiskCache::new(tmp.path().to_path_buf());
        let outcome = cache.lookup("wikitest", "abc", 60, 1010).await;
        assert!(matches!(outcome, LookupOutcome::Miss));
    }

    #[tokio::test]
    async fn store_then_hit() {
        let tmp = tempfile::tempdir().unwrap();
        let cache = DiskCache::new(tmp.path().to_path_buf());
        let body = b"hello".to_vec();
        let meta = make_meta(body.len() as u64);
        cache
            .store("wikitest", "abc", body.clone(), meta.clone(), 10, "LRU")
            .await
            .unwrap();

        let outcome = cache.lookup("wikitest", "abc", 60, 1010).await;
        match outcome {
            LookupOutcome::Hit(_, served_body) => assert_eq!(served_body, body),
            LookupOutcome::Miss => panic!("expected HIT"),
        }
    }

    #[tokio::test]
    async fn stale_entry_returns_miss_and_evicts() {
        let tmp = tempfile::tempdir().unwrap();
        let cache = DiskCache::new(tmp.path().to_path_buf());
        let meta = make_meta(5);
        cache
            .store("wikitest", "abc", b"hello".to_vec(), meta, 10, "LRU")
            .await
            .unwrap();

        // created_at = 1000, now = 2000, ttl = 60 → vencido por mucho
        let outcome = cache.lookup("wikitest", "abc", 60, 2000).await;
        assert!(matches!(outcome, LookupOutcome::Miss));

        // Próximo lookup también miss (ya se borró)
        let outcome2 = cache.lookup("wikitest", "abc", 60, 2000).await;
        assert!(matches!(outcome2, LookupOutcome::Miss));
    }

    #[tokio::test]
    async fn store_evicts_when_bucket_full() {
        let tmp = tempfile::tempdir().unwrap();
        let cache = DiskCache::new(tmp.path().to_path_buf());

        // Cuota 1MB. Insertar 11 entradas de 100KB → la primera (k0)
        // debe quedar evictada bajo FIFO.
        for i in 0..11 {
            let body = vec![0u8; 100 * 1024];
            let meta = make_meta(body.len() as u64);
            cache
                .store("wikitest", &format!("k{}", i), body, meta, 1, "FIFO")
                .await
                .unwrap();
        }

        let outcome = cache.lookup("wikitest", "k0", 3600, 1010).await;
        assert!(matches!(outcome, LookupOutcome::Miss), "k0 debio ser evictada");
        let outcome10 = cache.lookup("wikitest", "k10", 3600, 1010).await;
        assert!(matches!(outcome10, LookupOutcome::Hit(_, _)), "k10 debe estar");
    }
}

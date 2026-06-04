//! Bucket por dominio: lleva la cuenta del tamaño total cacheado en
//! disco y delega la decisión de víctima a la `Policy` configurada.
//!
//! No toca disco directamente: solo mantiene el índice en memoria y
//! devuelve qué keys debe borrar el caller (`DiskCache`).

use std::collections::HashMap;

use crate::error::invalid_policy::InvalidPolicyError;
use crate::policy::Policy;

/// Índice en memoria del cache de un dominio. Una instancia por dominio.
/// Sostiene la suma de tamaños + la política de reemplazo activa.
pub struct Bucket {
    /// Cuota máxima en bytes (derivada de `max_size_mb` del DomainConfig).
    pub max_size_bytes: u64,

    /// Suma actual de los tamaños de las entradas indexadas.
    pub current_size_bytes: u64,

    /// `key → size_bytes` para poder ajustar el contador al evictar.
    entries: HashMap<String, u64>,

    /// Política de reemplazo activa. Decide la víctima cuando hay que
    /// evictar para hacer espacio.
    policy: Policy,
}

impl Bucket {
    /// Construye un bucket vacío para un dominio. `policy_name` viene
    /// del campo `policy` del UrlConfig que disparó la creación.
    pub fn new(max_size_mb: u64, policy_name: &str) -> Result<Self, InvalidPolicyError> {
        let policy = Policy::from_str(policy_name)?;
        Ok(Self {
            max_size_bytes: max_size_mb.saturating_mul(1024 * 1024),
            current_size_bytes: 0,
            entries: HashMap::new(),
            policy,
        })
    }

    /// `true` si la key ya está indexada.
    pub fn contains(&self, key: &str) -> bool {
        self.entries.contains_key(key)
    }

    /// Registra un acceso a una key existente (cache HIT). No hace nada
    /// si la key no está en el bucket.
    pub fn record_access(&mut self, key: &str) {
        if self.entries.contains_key(key) {
            self.policy.record_access(key);
        }
    }

    /// Inserta una entrada. Si la key ya estaba, sobreescribe el tamaño
    /// (refresh tras stale). Devuelve la lista de keys que el caller
    /// debe borrar del disco para volver bajo `max_size_bytes`.
    pub fn insert(&mut self, key: String, size_bytes: u64) -> Vec<String> {
        if let Some(old_size) = self.entries.remove(&key) {
            self.current_size_bytes = self.current_size_bytes.saturating_sub(old_size);
            self.policy.remove(&key);
        }
        self.entries.insert(key.clone(), size_bytes);
        self.current_size_bytes = self.current_size_bytes.saturating_add(size_bytes);
        self.policy.record_insertion(key);
        self.evict_until_fits()
    }

    /// Borrado explícito (TTL expirado, dominio reconfigurado, etc.).
    /// Devuelve `true` si la key estaba indexada.
    pub fn remove(&mut self, key: &str) -> bool {
        if let Some(size) = self.entries.remove(key) {
            self.current_size_bytes = self.current_size_bytes.saturating_sub(size);
            self.policy.remove(key);
            true
        } else {
            false
        }
    }

    /// Loop interno: mientras el bucket exceda su cuota, pide víctima a
    /// la política y la elimina del índice. Si la política se queda sin
    /// víctimas (bucket más grande que cuota pero sin entradas), corta.
    fn evict_until_fits(&mut self) -> Vec<String> {
        let mut victims = Vec::new();
        while self.current_size_bytes > self.max_size_bytes {
            match self.policy.evict() {
                Some(victim_key) => {
                    if let Some(size) = self.entries.remove(&victim_key) {
                        self.current_size_bytes = self.current_size_bytes.saturating_sub(size);
                    }
                    victims.push(victim_key);
                }
                None => break,
            }
        }
        victims
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn new_with_valid_policy() {
        let bucket = Bucket::new(10, "LRU").unwrap();
        assert_eq!(bucket.max_size_bytes, 10 * 1024 * 1024);
        assert_eq!(bucket.current_size_bytes, 0);
    }

    #[test]
    fn new_rejects_invalid_policy() {
        let result = Bucket::new(10, "BOGUS");
        assert!(result.is_err());
    }

    #[test]
    fn insert_under_limit_does_not_evict() {
        // 1 MB de cuota, inserción de 100 KB
        let mut bucket = Bucket::new(1, "FIFO").unwrap();
        let victims = bucket.insert("k1".to_string(), 100 * 1024);
        assert!(victims.is_empty());
        assert_eq!(bucket.current_size_bytes, 100 * 1024);
        assert!(bucket.contains("k1"));
    }

    #[test]
    fn insert_over_limit_evicts_fifo_order() {
        // Cuota artesanal en bytes: 100. max_size_mb=0 sería 0; usamos
        // 1MB para tener números cómodos pero hacemos las entradas grandes.
        let mut bucket = Bucket::new(1, "FIFO").unwrap();
        // Llenar con 11 entradas de 100 KB → 1100 KB, supera la cuota.
        for i in 0..11 {
            bucket.insert(format!("k{}", i), 100 * 1024);
        }
        // FIFO: la primera ("k0") debe haber sido evictada.
        assert!(!bucket.contains("k0"));
        assert!(bucket.contains("k10"));
        assert!(bucket.current_size_bytes <= bucket.max_size_bytes);
    }

    #[test]
    fn record_access_changes_lru_victim() {
        let mut bucket = Bucket::new(1, "LRU").unwrap();
        bucket.insert("old".to_string(), 700 * 1024);
        bucket.insert("middle".to_string(), 200 * 1024);
        bucket.record_access("old"); // marcar "old" como recién accedida
        // Insertar 200 KB más fuerza eviction → "middle" debe caer (LRU sin acceso)
        let victims = bucket.insert("fresh".to_string(), 200 * 1024);
        assert!(victims.contains(&"middle".to_string()));
        assert!(bucket.contains("old"));
        assert!(bucket.contains("fresh"));
    }

    #[test]
    fn remove_drops_from_index_and_policy() {
        let mut bucket = Bucket::new(10, "FIFO").unwrap();
        bucket.insert("k1".to_string(), 500);
        assert!(bucket.remove("k1"));
        assert!(!bucket.contains("k1"));
        assert_eq!(bucket.current_size_bytes, 0);
    }

    #[test]
    fn insert_existing_key_replaces_size() {
        let mut bucket = Bucket::new(10, "FIFO").unwrap();
        bucket.insert("k1".to_string(), 1000);
        bucket.insert("k1".to_string(), 500); // refresh con tamaño distinto
        assert_eq!(bucket.current_size_bytes, 500);
        assert!(bucket.contains("k1"));
    }
}

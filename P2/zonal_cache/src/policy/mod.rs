//! Módulo `policy`: políticas de reemplazo para el cache de disco.
//!
//! Define cinco estados de política (FIFO, LRU, LFU, MRU, RANDOM) en
//! archivos separados y los une bajo el enum `Policy`. Cada variante
//! envuelve un struct de estado y delega las 4 operaciones de la
//! interfaz común: `record_insertion`, `record_access`, `evict`,
//! `remove`.
//!
//! El consumidor principal (Layer 7, cache de disco) sostiene un
//! `Policy` por bucket de dominio. La elección del algoritmo se hace en
//! `Policy::from_str` a partir del campo `policy` del `UrlConfig` que
//! devuelve el Node.js API.

pub mod fifo;
pub mod lfu;
pub mod lru;
pub mod mru;
pub mod random;

use crate::error::invalid_policy::InvalidPolicyError;
use fifo::FifoState;
use lfu::LfuState;
use lru::LruState;
use mru::MruState;
use random::RandomState;

/// Política de reemplazo activa para un bucket del cache de disco.
///
/// Cada variante envuelve el estado interno del algoritmo
/// correspondiente. Layer 7 tiene un `Policy` por dominio y llama a los
/// métodos de despacho (definidos abajo) para registrar inserciones,
/// accesos, y para pedir víctimas cuando el bucket se llena.
pub enum Policy {
    /// First In First Out: evicta la llave que entró primero.
    Fifo(FifoState),
    /// Least Recently Used: evicta la que lleva más tiempo sin ser tocada.
    Lru(LruState),
    /// Least Frequently Used: evicta la que tiene menor contador de accesos.
    Lfu(LfuState),
    /// Most Recently Used: evicta la que fue tocada más recientemente.
    Mru(MruState),
    /// Random: evicta una llave escogida al azar.
    Random(RandomState),
}

impl Policy {
    /// Construye un `Policy` a partir del nombre que viene en el
    /// `UrlConfig.policy` del Node.js API. La comparación es
    /// case-insensitive: acepta `"FIFO"`, `"fifo"`, `"Fifo"`, etc., y
    /// análogamente para `LRU`, `LFU`, `MRU`, `Random`. Esto es
    /// robusto contra variaciones de casing entre fuentes que pueden
    /// escribir el nombre en distinto casing (la spec del Node API
    /// usa `Random` mixed case, pero podríamos recibir `RANDOM` o
    /// `random` desde otras integraciones).
    /// Cualquier otra cadena devuelve `InvalidPolicyError` con el
    /// valor original (sin normalizar) para facilitar el debug.
    pub fn from_str(name: &str) -> Result<Self, InvalidPolicyError> {
        match name.to_uppercase().as_str() {
            "FIFO"   => Ok(Policy::Fifo(FifoState::new())),
            "LRU"    => Ok(Policy::Lru(LruState::new())),
            "LFU"    => Ok(Policy::Lfu(LfuState::new())),
            "MRU"    => Ok(Policy::Mru(MruState::new())),
            "RANDOM" => Ok(Policy::Random(RandomState::new())),
            _        => Err(InvalidPolicyError(name.to_string())),
        }
    }

    /// Despacha el registro de inserción a la variante activa.
    /// Layer 7 llama esto inmediatamente después de guardar el archivo
    /// en disco.
    pub fn record_insertion(&mut self, key: String) {
        match self {
            Policy::Fifo(state)   => state.record_insertion(key),
            Policy::Lru(state)    => state.record_insertion(key),
            Policy::Lfu(state)    => state.record_insertion(key),
            Policy::Mru(state)    => state.record_insertion(key),
            Policy::Random(state) => state.record_insertion(key),
        }
    }

    /// Despacha el registro de acceso a la variante activa.
    /// Layer 7 llama esto en cada cache HIT.
    pub fn record_access(&mut self, key: &str) {
        match self {
            Policy::Fifo(state)   => state.record_access(key),
            Policy::Lru(state)    => state.record_access(key),
            Policy::Lfu(state)    => state.record_access(key),
            Policy::Mru(state)    => state.record_access(key),
            Policy::Random(state) => state.record_access(key),
        }
    }

    /// Pide a la variante activa que escoja una víctima y la remueva
    /// del tracking. Devuelve la llave de la víctima o `None` si no hay
    /// nada que evictar.
    pub fn evict(&mut self) -> Option<String> {
        match self {
            Policy::Fifo(state)   => state.evict(),
            Policy::Lru(state)    => state.evict(),
            Policy::Lfu(state)    => state.evict(),
            Policy::Mru(state)    => state.evict(),
            Policy::Random(state) => state.evict(),
        }
    }

    /// Despacha el borrado explícito de una llave (ej. TTL expirado).
    pub fn remove(&mut self, key: &str) {
        match self {
            Policy::Fifo(state)   => state.remove(key),
            Policy::Lru(state)    => state.remove(key),
            Policy::Lfu(state)    => state.remove(key),
            Policy::Mru(state)    => state.remove(key),
            Policy::Random(state) => state.remove(key),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn from_str_accepts_fifo() {
        assert!(matches!(Policy::from_str("FIFO"), Ok(Policy::Fifo(_))));
    }

    #[test]
    fn from_str_accepts_lru() {
        assert!(matches!(Policy::from_str("LRU"), Ok(Policy::Lru(_))));
    }

    #[test]
    fn from_str_accepts_lfu() {
        assert!(matches!(Policy::from_str("LFU"), Ok(Policy::Lfu(_))));
    }

    #[test]
    fn from_str_accepts_mru() {
        assert!(matches!(Policy::from_str("MRU"), Ok(Policy::Mru(_))));
    }

    #[test]
    fn from_str_accepts_random() {
        assert!(matches!(Policy::from_str("RANDOM"), Ok(Policy::Random(_))));
    }

    #[test]
    fn from_str_rejects_unknown() {
        let result = Policy::from_str("FOO");
        match result {
            Err(error) => assert_eq!(error.0, "FOO"),
            Ok(_) => panic!("expected InvalidPolicyError"),
        }
    }

    #[test]
    fn from_str_accepts_mixed_case() {
        // El contrato del Node API usa `Random` mixed case. Aceptamos
        // cualquier casing para ser robustos a variaciones entre fuentes.
        assert!(matches!(Policy::from_str("Random"), Ok(Policy::Random(_))));
        assert!(matches!(Policy::from_str("random"), Ok(Policy::Random(_))));
        assert!(matches!(Policy::from_str("lru"),    Ok(Policy::Lru(_))));
        assert!(matches!(Policy::from_str("Lru"),    Ok(Policy::Lru(_))));
        assert!(matches!(Policy::from_str("FiFo"),   Ok(Policy::Fifo(_))));
    }

    #[test]
    fn fifo_dispatch_evicts_in_order() {
        let mut policy = Policy::from_str("FIFO").unwrap();
        policy.record_insertion("a".to_string());
        policy.record_insertion("b".to_string());
        assert_eq!(policy.evict(), Some("a".to_string()));
        assert_eq!(policy.evict(), Some("b".to_string()));
        assert_eq!(policy.evict(), None);
    }

    #[test]
    fn lfu_dispatch_evicts_least_used() {
        let mut policy = Policy::from_str("LFU").unwrap();
        policy.record_insertion("a".to_string());
        policy.record_insertion("b".to_string());
        policy.record_access("a");
        // "b" tiene contador 0, "a" tiene contador 1. Evicta "b".
        assert_eq!(policy.evict(), Some("b".to_string()));
    }

    #[test]
    fn dispatch_remove_skips_evict() {
        let mut policy = Policy::from_str("FIFO").unwrap();
        policy.record_insertion("a".to_string());
        policy.record_insertion("b".to_string());
        policy.remove("a");
        assert_eq!(policy.evict(), Some("b".to_string()));
    }
}

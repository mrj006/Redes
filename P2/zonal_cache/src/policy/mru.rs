use std::collections::HashMap;
use std::time::Instant;

/// Estado interno de la política MRU (Most Recently Used).
///
/// Estructura idéntica a `LruState`: un mapa de llave → `Instant` del
/// último toque. La diferencia con LRU está sólo en `evict`: MRU saca la
/// llave con el timestamp más reciente (máximo), no el más antiguo.
///
/// Útil para workloads donde lo recientemente accedido NO se va a volver
/// a acceder pronto (ej. un scan secuencial de un archivo grande).
pub struct MruState {
    /// Mapa llave → timestamp del último toque. Se actualiza tanto en
    /// `record_insertion` como en `record_access`.
    last_touched: HashMap<String, Instant>,
}

impl MruState {
    /// Crea un estado MRU vacío.
    pub fn new() -> Self {
        Self { last_touched: HashMap::new() }
    }

    /// Registra que un archivo nuevo entró al bucket con el timestamp
    /// actual. Misma semántica que en `LruState`.
    pub fn record_insertion(&mut self, key: String) {
        self.last_touched.insert(key, Instant::now());
    }

    /// Registra que un archivo fue accedido: actualiza su timestamp al
    /// momento actual. Llaves desconocidas se ignoran silenciosamente.
    pub fn record_access(&mut self, key: &str) {
        if self.last_touched.contains_key(key) {
            self.last_touched.insert(key.to_string(), Instant::now());
        }
    }

    /// Elige y remueve la víctima: la llave con el timestamp más
    /// reciente (máximo). Devuelve `None` si no hay nada que evictar.
    pub fn evict(&mut self) -> Option<String> {
        let newest_key = self.last_touched
            .iter()
            .max_by_key(|(_, instant)| *instant)
            .map(|(key, _)| key.clone())?;

        self.last_touched.remove(&newest_key);
        Some(newest_key)
    }

    /// Quita una llave específica del tracking.
    pub fn remove(&mut self, key: &str) {
        self.last_touched.remove(key);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::thread::sleep;
    use std::time::Duration;

    #[test]
    fn evict_from_empty_returns_none() {
        let mut state = MruState::new();
        assert_eq!(state.evict(), None);
    }

    #[test]
    fn single_insert_then_evict() {
        let mut state = MruState::new();
        state.record_insertion("a".to_string());
        assert_eq!(state.evict(), Some("a".to_string()));
        assert_eq!(state.evict(), None);
    }

    #[test]
    fn evicts_most_recently_touched() {
        let mut state = MruState::new();
        state.record_insertion("a".to_string());
        sleep(Duration::from_millis(2));
        state.record_insertion("b".to_string());
        sleep(Duration::from_millis(2));
        state.record_insertion("c".to_string());
        sleep(Duration::from_millis(2));
        // Refrescar "a" para que sea el más reciente. MRU lo evicta.
        state.record_access("a");
        assert_eq!(state.evict(), Some("a".to_string()));
    }

    #[test]
    fn access_unknown_key_is_noop() {
        let mut state = MruState::new();
        state.record_insertion("a".to_string());
        state.record_access("does-not-exist");
        assert_eq!(state.evict(), Some("a".to_string()));
    }

    #[test]
    fn remove_deletes_explicit_key() {
        let mut state = MruState::new();
        state.record_insertion("a".to_string());
        sleep(Duration::from_millis(2));
        state.record_insertion("b".to_string());
        // Sin remove, MRU evictaría "b". Lo borramos explícitamente y
        // entonces evict devuelve "a" (la única llave restante).
        state.remove("b");
        assert_eq!(state.evict(), Some("a".to_string()));
    }

    #[test]
    fn remove_unknown_key_is_noop() {
        let mut state = MruState::new();
        state.record_insertion("a".to_string());
        state.remove("does-not-exist");
        assert_eq!(state.evict(), Some("a".to_string()));
    }
}

use std::collections::HashMap;
use std::time::Instant;

/// Estado interno de la política LRU (Least Recently Used).
///
/// Asocia cada llave a un `Instant` que representa cuándo fue tocada por
/// última vez (insertada o accedida). Cuando hay que evictar, sale la
/// llave con el `Instant` más antiguo: el archivo que lleva más tiempo
/// sin que nadie lo lea.
pub struct LruState {
    /// Mapa de llave → timestamp del último toque. Se actualiza tanto
    /// en `record_insertion` como en `record_access`. Usar `HashMap` con
    /// scan O(n) al evictar es aceptable para nuestros buckets (decenas
    /// de entradas); si crece, se puede migrar a un linked list + map.
    last_touched: HashMap<String, Instant>,
}

impl LruState {
    /// Crea un estado LRU vacío.
    pub fn new() -> Self {
        Self { last_touched: HashMap::new() }
    }

    /// Registra que un archivo nuevo entró al bucket con el timestamp
    /// actual. Si la llave ya existiera (no debería suceder, sería un
    /// bug del caller), su timestamp se sobrescribe.
    pub fn record_insertion(&mut self, key: String) {
        self.last_touched.insert(key, Instant::now());
    }

    /// Registra que un archivo fue accedido: actualiza su timestamp al
    /// momento actual. Si la llave no está en el tracking (ej. el caller
    /// preguntó por un archivo que no le pertenece a este bucket), se
    /// hace silenciosamente nada para evitar contaminar el estado.
    pub fn record_access(&mut self, key: &str) {
        if self.last_touched.contains_key(key) {
            self.last_touched.insert(key.to_string(), Instant::now());
        }
    }

    /// Elige y remueve la víctima: la llave con el timestamp más
    /// antiguo (mínimo). Devuelve `None` si no hay nada que evictar.
    /// El scan es O(n) sobre el mapa; aceptable para buckets pequeños.
    pub fn evict(&mut self) -> Option<String> {
        let oldest_key = self.last_touched
            .iter()
            .min_by_key(|(_, instant)| *instant)
            .map(|(key, _)| key.clone())?;

        self.last_touched.remove(&oldest_key);
        Some(oldest_key)
    }

    /// Quita una llave específica del tracking (ej. TTL expirado). Si
    /// la llave no está, no hace nada.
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
        let mut state = LruState::new();
        assert_eq!(state.evict(), None);
    }

    #[test]
    fn single_insert_then_evict() {
        let mut state = LruState::new();
        state.record_insertion("a".to_string());
        assert_eq!(state.evict(), Some("a".to_string()));
        assert_eq!(state.evict(), None);
    }

    #[test]
    fn evicts_least_recently_touched() {
        let mut state = LruState::new();
        state.record_insertion("a".to_string());
        sleep(Duration::from_millis(2));
        state.record_insertion("b".to_string());
        sleep(Duration::from_millis(2));
        state.record_insertion("c".to_string());
        sleep(Duration::from_millis(2));
        // Refrescar "a" para que ya no sea el más antiguo. Ahora el más antiguo es "b".
        state.record_access("a");
        assert_eq!(state.evict(), Some("b".to_string()));
    }

    #[test]
    fn access_unknown_key_is_noop() {
        let mut state = LruState::new();
        state.record_insertion("a".to_string());
        state.record_access("does-not-exist");
        // "a" sigue siendo el único en el mapa.
        assert_eq!(state.evict(), Some("a".to_string()));
    }

    #[test]
    fn remove_deletes_explicit_key() {
        let mut state = LruState::new();
        state.record_insertion("a".to_string());
        sleep(Duration::from_millis(2));
        state.record_insertion("b".to_string());
        state.remove("a");
        assert_eq!(state.evict(), Some("b".to_string()));
    }

    #[test]
    fn remove_unknown_key_is_noop() {
        let mut state = LruState::new();
        state.record_insertion("a".to_string());
        state.remove("does-not-exist");
        assert_eq!(state.evict(), Some("a".to_string()));
    }
}

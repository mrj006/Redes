use std::collections::HashMap;

/// Estado interno de la política LFU (Least Frequently Used).
///
/// Asocia cada llave a un contador `u64` que cuenta cuántas veces fue
/// accedida desde que entró al bucket. Cuando hay que evictar, sale la
/// llave con el contador más pequeño (la "menos popular").
///
/// Limitación conocida: el contador no decae. Un archivo que fue muy
/// popular hace tiempo queda blindado para siempre (problema del aging
/// en LFU clásico). Esta implementación es la versión simple sin aging,
/// suficiente para el enunciado.
pub struct LfuState {
    /// Mapa llave → contador de accesos. `u64` para evitar overflow en
    /// archivos perma-hot que acumulan billones de hits.
    counts: HashMap<String, u64>,
}

impl LfuState {
    /// Crea un estado LFU vacío.
    pub fn new() -> Self {
        Self { counts: HashMap::new() }
    }

    /// Registra que un archivo nuevo entró al bucket. Inicializa su
    /// contador en 0: el archivo está en el cache pero todavía no ha
    /// sido leído. Si la llave ya existía (bug del caller), se reinicia
    /// a 0.
    pub fn record_insertion(&mut self, key: String) {
        self.counts.insert(key, 0);
    }

    /// Registra que un archivo fue accedido: incrementa su contador en
    /// 1. Si la llave no está en el tracking, no hace nada.
    pub fn record_access(&mut self, key: &str) {
        if let Some(count) = self.counts.get_mut(key) {
            *count += 1;
        }
    }

    /// Elige y remueve la víctima: la llave con el contador más
    /// pequeño. Si dos llaves empatan en contador, el ganador depende
    /// del orden de iteración del `HashMap` (arbitrario pero
    /// determinístico dentro de una misma corrida). Devuelve `None` si
    /// no hay nada que evictar.
    pub fn evict(&mut self) -> Option<String> {
        let least_used_key = self.counts
            .iter()
            .min_by_key(|(_, count)| *count)
            .map(|(key, _)| key.clone())?;

        self.counts.remove(&least_used_key);
        Some(least_used_key)
    }

    /// Quita una llave específica del tracking (ej. TTL expirado).
    pub fn remove(&mut self, key: &str) {
        self.counts.remove(key);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evict_from_empty_returns_none() {
        let mut state = LfuState::new();
        assert_eq!(state.evict(), None);
    }

    #[test]
    fn single_insert_then_evict() {
        let mut state = LfuState::new();
        state.record_insertion("a".to_string());
        assert_eq!(state.evict(), Some("a".to_string()));
        assert_eq!(state.evict(), None);
    }

    #[test]
    fn evicts_least_frequently_accessed() {
        let mut state = LfuState::new();
        state.record_insertion("a".to_string());
        state.record_insertion("b".to_string());
        state.record_insertion("c".to_string());

        // "a" recibe 5 accesos, "b" recibe 2, "c" no recibe ninguno.
        for _ in 0..5 {
            state.record_access("a");
        }
        for _ in 0..2 {
            state.record_access("b");
        }
        // "c" tiene el contador más bajo (0); se evicta primero.
        assert_eq!(state.evict(), Some("c".to_string()));
        // Luego "b" (2 accesos).
        assert_eq!(state.evict(), Some("b".to_string()));
        // Por último "a" (5 accesos).
        assert_eq!(state.evict(), Some("a".to_string()));
    }

    #[test]
    fn access_unknown_key_is_noop() {
        let mut state = LfuState::new();
        state.record_insertion("a".to_string());
        // Acceder a una llave no trackeada no la agrega.
        state.record_access("does-not-exist");
        assert_eq!(state.evict(), Some("a".to_string()));
    }

    #[test]
    fn remove_deletes_explicit_key() {
        let mut state = LfuState::new();
        state.record_insertion("a".to_string());
        state.record_insertion("b".to_string());
        state.record_access("a");
        // Sin remove, "b" (count=0) se evictaría primero. Removemos "a"
        // explícitamente, dejando sólo "b" en el tracking.
        state.remove("a");
        assert_eq!(state.evict(), Some("b".to_string()));
    }

    #[test]
    fn remove_unknown_key_is_noop() {
        let mut state = LfuState::new();
        state.record_insertion("a".to_string());
        state.remove("does-not-exist");
        assert_eq!(state.evict(), Some("a".to_string()));
    }
}

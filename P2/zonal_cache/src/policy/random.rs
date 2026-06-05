use rand::{RngExt, SeedableRng};
use rand::rngs::StdRng;

/// Estado interno de la política RANDOM.
///
/// Guarda las llaves en un `Vec<String>` plano y un generador de
/// números pseudoaleatorios (`StdRng`). Al evictar, escoge un índice
/// aleatorio y lo remueve con `swap_remove` (O(1), reordena el vector).
///
/// El RNG vive dentro del struct para que la política sea autocontenida
/// y testeable de forma determinística usando `with_seed`.
pub struct RandomState {
    /// Lista de llaves trackeadas. El orden no importa: RANDOM ignora
    /// inserción y accesos para decidir la víctima.
    keys: Vec<String>,

    /// Generador de números pseudoaleatorios. `StdRng` es seedable y
    /// rápido. En producción se construye con `from_os_rng` (entropía
    /// real del sistema); en tests con `seed_from_u64` para resultados
    /// reproducibles.
    rng: StdRng,
}

impl RandomState {
    /// Constructor de producción. Inicializa el RNG sembrando a partir
    /// del generador thread-local de `rand`, que a su vez se siembra
    /// con entropía del sistema operativo. Cada corrida del binario
    /// produce una secuencia aleatoria distinta.
    pub fn new() -> Self {
        Self {
            keys: Vec::new(),
            rng: StdRng::from_rng(&mut rand::rng()),
        }
    }

    /// Constructor de tests. Inicializa el RNG con una semilla fija, lo
    /// que hace que la secuencia de elecciones sea reproducible entre
    /// corridas. Usar sólo en tests; en producción usar `new`.
    pub fn with_seed(seed: u64) -> Self {
        Self {
            keys: Vec::new(),
            rng: StdRng::seed_from_u64(seed),
        }
    }

    /// Registra que un archivo nuevo entró al bucket. Lo añade al final
    /// del vector. El orden de inserción es irrelevante para RANDOM,
    /// pero usar `push` es O(1) amortizado.
    pub fn record_insertion(&mut self, key: String) {
        self.keys.push(key);
    }

    /// Registra que un archivo fue accedido. RANDOM ignora accesos.
    pub fn record_access(&mut self, _key: &str) {
        // RANDOM no usa información de acceso.
    }

    /// Elige y remueve una víctima aleatoria. Devuelve `None` si el
    /// vector está vacío. Usa `swap_remove` (O(1)) porque RANDOM no
    /// preserva orden.
    pub fn evict(&mut self) -> Option<String> {
        if self.keys.is_empty() {
            return None;
        }
        let index = self.rng.random_range(0..self.keys.len());
        Some(self.keys.swap_remove(index))
    }

    /// Quita una llave específica del tracking. Hace un `position` scan
    /// O(n) y luego `swap_remove`. Si la llave no está, no hace nada.
    pub fn remove(&mut self, key: &str) {
        if let Some(position) = self.keys.iter().position(|item| item == key) {
            self.keys.swap_remove(position);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evict_from_empty_returns_none() {
        let mut state = RandomState::with_seed(42);
        assert_eq!(state.evict(), None);
    }

    #[test]
    fn single_insert_then_evict() {
        let mut state = RandomState::with_seed(42);
        state.record_insertion("a".to_string());
        assert_eq!(state.evict(), Some("a".to_string()));
        assert_eq!(state.evict(), None);
    }

    #[test]
    fn evict_returns_one_of_the_inserted_keys() {
        let mut state = RandomState::with_seed(42);
        state.record_insertion("a".to_string());
        state.record_insertion("b".to_string());
        state.record_insertion("c".to_string());

        let victim = state.evict().unwrap();
        assert!(
            victim == "a" || victim == "b" || victim == "c",
            "victim must be one of the inserted keys, got: {}",
            victim
        );
    }

    #[test]
    fn drains_all_keys_eventually() {
        let mut state = RandomState::with_seed(42);
        state.record_insertion("a".to_string());
        state.record_insertion("b".to_string());
        state.record_insertion("c".to_string());

        let mut seen = std::collections::HashSet::new();
        seen.insert(state.evict().unwrap());
        seen.insert(state.evict().unwrap());
        seen.insert(state.evict().unwrap());
        assert_eq!(seen.len(), 3, "all three keys must be evicted exactly once");
        assert_eq!(state.evict(), None);
    }

    #[test]
    fn access_is_noop() {
        let mut state = RandomState::with_seed(42);
        state.record_insertion("a".to_string());
        state.record_access("a");
        state.record_access("a");
        // Sigue habiendo exactamente una llave que evictar.
        assert_eq!(state.evict(), Some("a".to_string()));
        assert_eq!(state.evict(), None);
    }

    #[test]
    fn remove_deletes_explicit_key() {
        let mut state = RandomState::with_seed(42);
        state.record_insertion("a".to_string());
        state.record_insertion("b".to_string());
        state.remove("a");
        // Sólo "b" queda; evict debe devolverla.
        assert_eq!(state.evict(), Some("b".to_string()));
        assert_eq!(state.evict(), None);
    }

    #[test]
    fn remove_unknown_key_is_noop() {
        let mut state = RandomState::with_seed(42);
        state.record_insertion("a".to_string());
        state.remove("does-not-exist");
        assert_eq!(state.evict(), Some("a".to_string()));
    }
}

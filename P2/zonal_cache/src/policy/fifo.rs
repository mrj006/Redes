use std::collections::VecDeque;

/// Estado interno de la política FIFO (First In First Out).
///
/// Mantiene una cola con las llaves de los archivos en el orden en que
/// fueron insertados. Cuando hay que evictar, sale el primero que entró.
/// Los accesos posteriores NO mueven al archivo dentro de la cola: FIFO
/// ignora el patrón de accesos por completo.
pub struct FifoState {
    /// Cola de llaves en orden de inserción. `push_back` al insertar,
    /// `pop_front` al evictar. Ambas operaciones son O(1) en `VecDeque`.
    queue: VecDeque<String>,
}

impl FifoState {
    /// Crea un estado FIFO vacío. Usado por `Policy::from_str` cuando
    /// el Node.js API entrega un `UrlConfig` con `policy = "FIFO"`.
    pub fn new() -> Self {
        Self { queue: VecDeque::new() }
    }

    /// Registra que un archivo nuevo entró al bucket. Lo coloca al final
    /// de la cola (push_back), marcándolo como el más reciente en entrar.
    pub fn record_insertion(&mut self, key: String) {
        self.queue.push_back(key);
    }

    /// Registra que un archivo fue accedido. FIFO ignora accesos, así
    /// que este método no hace nada. Existe para mantener la interfaz
    /// uniforme entre las cinco políticas.
    pub fn record_access(&mut self, _key: &str) {
        // FIFO no usa información de acceso.
    }

    /// Elige y remueve la víctima: la llave al frente de la cola (la que
    /// entró primero). Devuelve `None` si la cola está vacía. La llave
    /// devuelta queda fuera del tracking del policy state; el caller la
    /// usa para borrar el archivo del disco.
    pub fn evict(&mut self) -> Option<String> {
        self.queue.pop_front()
    }

    /// Quita una llave específica de la cola, por ejemplo cuando el TTL
    /// del archivo expira y el caller ya lo borró del disco. Si la llave
    /// no está en la cola, no hace nada. Costo O(n) por el `position`
    /// scan; aceptable porque los buckets tienen pocas decenas de
    /// entradas.
    pub fn remove(&mut self, key: &str) {
        if let Some(position) = self.queue.iter().position(|item| item == key) {
            self.queue.remove(position);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evict_from_empty_returns_none() {
        let mut state = FifoState::new();
        assert_eq!(state.evict(), None);
    }

    #[test]
    fn single_insert_then_evict() {
        let mut state = FifoState::new();
        state.record_insertion("a".to_string());
        assert_eq!(state.evict(), Some("a".to_string()));
        assert_eq!(state.evict(), None);
    }

    #[test]
    fn evicts_in_insertion_order() {
        let mut state = FifoState::new();
        state.record_insertion("a".to_string());
        state.record_insertion("b".to_string());
        state.record_insertion("c".to_string());
        assert_eq!(state.evict(), Some("a".to_string()));
        assert_eq!(state.evict(), Some("b".to_string()));
        assert_eq!(state.evict(), Some("c".to_string()));
        assert_eq!(state.evict(), None);
    }

    #[test]
    fn access_does_not_change_order() {
        let mut state = FifoState::new();
        state.record_insertion("a".to_string());
        state.record_insertion("b".to_string());
        // FIFO ignora accesos: aunque "a" sea accedido, sigue siendo el primero en salir.
        state.record_access("a");
        state.record_access("a");
        state.record_access("a");
        assert_eq!(state.evict(), Some("a".to_string()));
    }

    #[test]
    fn remove_deletes_explicit_key() {
        let mut state = FifoState::new();
        state.record_insertion("a".to_string());
        state.record_insertion("b".to_string());
        state.record_insertion("c".to_string());
        state.remove("b");
        assert_eq!(state.evict(), Some("a".to_string()));
        assert_eq!(state.evict(), Some("c".to_string()));
    }

    #[test]
    fn remove_unknown_key_is_noop() {
        let mut state = FifoState::new();
        state.record_insertion("a".to_string());
        state.remove("does-not-exist");
        assert_eq!(state.evict(), Some("a".to_string()));
    }
}

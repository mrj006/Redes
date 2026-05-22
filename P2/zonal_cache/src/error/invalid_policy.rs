use std::{error::Error, fmt};

/// Error que indica que una cadena recibida como nombre de política de
/// reemplazo no corresponde a ninguna política soportada.
///
/// Las políticas válidas son `"FIFO"`, `"LRU"`, `"LFU"`, `"MRU"` y
/// `"RANDOM"` (uppercase, sin variaciones). Se produce cuando
/// `Policy::from_str` recibe cualquier otra cadena, por ejemplo si el
/// Node.js API devuelve un valor con typo o un nombre nuevo aún no
/// soportado por el Zonal Cache.
#[derive(Debug, Clone)]
pub struct InvalidPolicyError(pub String);

/// Implementación de `Display` para imprimir un mensaje legible cuando
/// el error se loggea o se propaga como `io::Error`. Mensaje en inglés
/// por consistencia con el resto del crate.
impl fmt::Display for InvalidPolicyError {
    /// Escribe "unknown replacement policy: {nombre}" en el formatter.
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "unknown replacement policy: {}", self.0)
    }
}

/// Marca a `InvalidPolicyError` como un error estándar de Rust. `impl`
/// vacío porque `Debug + Display` ya proveen toda la información que
/// necesita el trait `Error`.
impl Error for InvalidPolicyError {}

/// Permite convertir un `InvalidPolicyError` a `std::io::Error` con el
/// operador `?`. Mantiene el patrón de error handling del P1: todos los
/// errores del crate se colapsan a `io::Error` con `ErrorKind::Other`.
impl From<InvalidPolicyError> for std::io::Error {
    /// Envuelve el `InvalidPolicyError` dentro de un `io::Error` con
    /// `ErrorKind::Other`, preservando el mensaje original.
    fn from(error: InvalidPolicyError) -> std::io::Error {
        std::io::Error::new(std::io::ErrorKind::Other, error)
    }
}

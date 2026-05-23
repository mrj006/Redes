use std::{error::Error, fmt};

/// Error que indica que el Node.js API respondió 404 al pedir la
/// configuración de un dominio: el dominio no existe en Firestore.
///
/// El campo único guarda el `domain_id` que se intentó resolver, para
/// poder loggearlo y para que el handler de Layer 5 lo incluya en la
/// respuesta 404 que el cliente final recibe.
#[derive(Debug, Clone)]
pub struct DomainNotFoundError(pub String);

/// Implementación de `Display` para que el error se imprima legible en
/// los logs. Mensaje en inglés para mantener consistencia con el resto
/// del crate.
impl fmt::Display for DomainNotFoundError {
    /// Escribe `"domain not found in Node API: {id}"` en el formatter.
    fn fmt(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
        write!(formatter, "domain not found in Node API: {}", self.0)
    }
}

/// Marca a `DomainNotFoundError` como un error estándar de Rust.
impl Error for DomainNotFoundError {}

/// Permite que el operador `?` convierta este error a `io::Error`,
/// igual que el resto de los errores del crate. Mantiene un único tipo
/// de error que cualquier `io::Result<...>` puede propagar río arriba.
impl From<DomainNotFoundError> for std::io::Error {
    /// Envuelve el `DomainNotFoundError` en un `io::Error` con
    /// `ErrorKind::Other`, conservando el mensaje original.
    fn from(error: DomainNotFoundError) -> std::io::Error {
        std::io::Error::new(std::io::ErrorKind::Other, error)
    }
}

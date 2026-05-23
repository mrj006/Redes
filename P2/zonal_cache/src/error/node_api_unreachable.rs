use std::{error::Error, fmt};

/// Error que indica que el Node.js API no respondió como se esperaba.
///
/// Se produce en cualquiera de estas situaciones:
/// - fallo de red al enviar la request (timeout, DNS, conexión cerrada)
/// - status HTTP inesperado (ni 200, ni 401/403 para los endpoints de
///   auth, ni 404 para el endpoint de config)
/// - body inválido (JSON no parseable, campos faltantes)
///
/// El campo único contiene una descripción breve del problema
/// (incluyendo el status code o la causa de red) para facilitar el
/// debug en los logs.
#[derive(Debug, Clone)]
pub struct NodeApiUnreachableError(pub String);

/// Implementación de `Display` que produce `"Node API unreachable: {detalle}"`.
impl fmt::Display for NodeApiUnreachableError {
    fn fmt(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
        write!(formatter, "Node API unreachable: {}", self.0)
    }
}

/// Marca a `NodeApiUnreachableError` como un error estándar de Rust.
impl Error for NodeApiUnreachableError {}

/// Convierte el error a `io::Error` con `ErrorKind::Other` para que
/// pueda propagarse vía `?` por funciones que devuelvan `io::Result`.
impl From<NodeApiUnreachableError> for std::io::Error {
    fn from(error: NodeApiUnreachableError) -> std::io::Error {
        std::io::Error::new(std::io::ErrorKind::Other, error)
    }
}

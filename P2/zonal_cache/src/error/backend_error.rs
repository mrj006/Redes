use std::fmt;

/// Error tipado de las llamadas al Node API. Reemplaza el matching por
/// substring del mensaje: el handler decide el status HTTP según la
/// variante, no según el texto.
#[derive(Debug)]
pub enum BackendError {
    /// El dominio no existe en el backend (HTTP 404 del Node API).
    DomainNotFound(String),

    /// El backend no respondió, devolvió un estado inesperado o 5xx,
    /// falló la red, o el body no se pudo parsear. Todo lo que no sea
    /// "dominio inexistente" cae acá.
    Unreachable(String),
}

impl fmt::Display for BackendError {
    fn fmt(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
        match self {
            BackendError::DomainNotFound(domain) => {
                write!(formatter, "domain not found: {}", domain)
            }
            BackendError::Unreachable(detail) => {
                write!(formatter, "Node API unreachable: {}", detail)
            }
        }
    }
}

impl std::error::Error for BackendError {}

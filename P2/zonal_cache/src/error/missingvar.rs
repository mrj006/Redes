use std::{error::Error, fmt};

/// Error que indica que una variable de entorno requerida no está definida
/// ni en `std::env` ni en el archivo `.env`.
///
/// Contiene el nombre de la variable faltante para poder reportarlo en
/// logs y mensajes de error. Se usa principalmente desde `env::env::get_env`
/// y se propaga como `io::Error` gracias al `impl From` definido más abajo.
#[derive(Debug, Clone)]
pub struct MissingVarError(pub String);

/// Implementación de `Display` para que el error se imprima de forma
/// legible en los logs. El mensaje se mantiene en inglés por consistencia
/// con el estilo del P1 dns_interceptor (decisión de estilo registrada en
/// memoria).
impl fmt::Display for MissingVarError {
    /// Escribe el mensaje "environment variable not set: {nombre}" en el
    /// formatter recibido.
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "environment variable not set: {}", self.0)
    }
}

/// Marca a `MissingVarError` como un error estándar de Rust.
/// Es un `impl` vacío porque `Debug + Display` ya proveen toda la
/// información que necesita el trait `Error`.
impl Error for MissingVarError {}

/// Permite convertir un `MissingVarError` a `std::io::Error` con el
/// operador `?`. Necesario porque `get_env` devuelve `io::Result<String>`
/// y cualquier función río arriba que use el patrón `?` requiere esta
/// conversión automática.
impl From<MissingVarError> for std::io::Error {
    /// Envuelve el `MissingVarError` dentro de un `io::Error` con
    /// `ErrorKind::Other`, preservando el mensaje original.
    fn from(error: MissingVarError) -> std::io::Error {
        std::io::Error::new(std::io::ErrorKind::Other, error)
    }
}

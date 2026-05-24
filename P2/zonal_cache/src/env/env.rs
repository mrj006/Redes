use std::io::Result;
use std::sync::{Arc, LazyLock};
use parking_lot::Mutex;

use crate::error::missingvar::MissingVarError;
use crate::models::env::Env;

/// Singleton global con la instancia de `Env` que carga el archivo `.env`.
///
/// Se inicializa con `LazyLock` la primera vez que alguien llama a
/// `get_env`. Está envuelto en `Arc<Mutex<...>>` para mantener simetría
/// con el P1 dns_interceptor (aunque `Env` es solo-lectura, el patrón
/// quedó así por consistencia). Vive durante todo el proceso.
static ENV: LazyLock<Arc<Mutex<Env>>> = LazyLock::new(|| build());

/// Constructor interno del singleton. Solo se ejecuta una vez, en la
/// primera llamada a `get_env`. Llama a `Env::new()` para parsear el
/// archivo `.env`.
fn build() -> Arc<Mutex<Env>> {
    Arc::new(Mutex::new(Env::new()))
}

/// API pública para leer una variable de entorno desde cualquier punto
/// del crate.
///
/// Sigue el orden de precedencia definido en `Env::get`: primero busca
/// en `std::env` (variables del runtime), si no la encuentra busca en el
/// archivo `.env`. Si tampoco está, devuelve un `MissingVarError`
/// envuelto en `io::Error` para que sea propagable con `?`.
pub fn get_env(key: &str) -> Result<String> {
    let env = Arc::clone(&*ENV);
    let env = env.lock();

    match env.get(key) {
        Some(value) => Ok(value),
        None => Err(MissingVarError(key.to_string()).into()),
    }
}

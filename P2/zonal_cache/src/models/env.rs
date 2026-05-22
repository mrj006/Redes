use envie::Envie;

/// Wrapper sobre `envie::Envie` que aplica el orden de precedencia
/// "runtime env > archivo .env".
///
/// Existe para que el resto del crate consulte un único punto cuando
/// necesita una variable de entorno, sin tener que recordar el fallback
/// al `.env`. Vive como singleton dentro de `env::env::ENV`.
pub struct Env {
    /// Mapa con las variables cargadas desde el archivo `.env`.
    /// Se construye una sola vez en `Env::new()`. Si el archivo no
    /// existe o no es legible, queda como `HashMap` vacío.
    default_values: Envie
}

impl Env {
    /// Crea una nueva instancia leyendo el archivo `.env` del directorio
    /// actual.
    ///
    /// Si `Envie::load()` falla (archivo ausente, sin permisos, formato
    /// inválido), se construye un mapa vacío en vez de propagar el error.
    /// Esto permite que el binario corra solo con variables del runtime
    /// cuando se despliega en Kubernetes, donde no hay archivo `.env`.
    pub fn new() -> Self {
        // Si `Envie::load` falla (`.env` ausente, malformado, etc.),
        // caemos en un mapa vacio. El proceso sigue funcionando porque
        // `get` consulta primero `std::env::var` y solo usa este mapa
        // como fallback.
        let default_values = match Envie::load() {
            Ok(env) => env,
            Err(_) => {
              let new_map: std::collections::HashMap<String, String> = std::collections::HashMap::new();
              Envie {
                variables: new_map
              }
            },
        };

        Self { default_values }
    }

    /// Devuelve el valor de la variable `key`.
    ///
    /// Orden de búsqueda:
    /// 1. `std::env::var(key)` — variables exportadas al proceso (las que
    ///    inyecta Kubernetes o el shell).
    /// 2. Si no está, busca en el `HashMap` cargado desde el archivo
    ///    `.env`.
    ///
    /// Devuelve `None` si la variable no aparece en ninguno de los dos.
    pub fn get(&self, key: &str) -> Option<String> {
        std::env::var(key).ok().or_else(|| self.default_values.get(key))
    }
}

use serde::Deserialize;
use std::fmt;

/// Token de sesión emitido por el Node.js API tras un login exitoso
/// (`POST /api/cache/auth/login`). El Zonal Cache lo entrega al
/// cliente como cookie en la respuesta de Layer 6 (futuro) y luego lo
/// re-valida en cada request autenticado vía `verify_session` (sin
/// cache local, decisión de diseño previa: logout instantáneo).
///
/// El campo `token` es **sensible**: nunca debe imprimirse en logs.
/// Por eso `Debug` está implementado manualmente para redactarlo a
/// `"***"`. Si en el futuro alguien hace `format!("{:?}", token)`,
/// solo verá la fecha de expiración, no el valor real del JWT.
#[derive(Clone, Deserialize, PartialEq)]
pub struct SessionToken {
    /// JWT firmado por el Node API con `JWT_CACHE_SECRET` y claim
    /// `type: "cache_session"`. Vida útil de 1h según el contrato del
    /// Node API.
    pub token: String,

    /// Timestamp de expiración como segundos desde Unix epoch (u64),
    /// tal como lo envía el Node API. Se guarda como número crudo para
    /// evitar acoplar este modelo a `chrono`; el consumidor convierte
    /// si necesita comparar con tiempos relativos.
    pub expires_at: u64,
}

/// Implementación manual de `Debug` que redacta el token. La función
/// estándar `derive(Debug)` imprimiría el JWT entero, lo que sería un
/// leak de credenciales en logs. Acá reemplazamos el valor por
/// `"***"` y dejamos `expires_at` visible (no es sensible).
impl fmt::Debug for SessionToken {
    fn fmt(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
        formatter
            .debug_struct("SessionToken")
            .field("token", &"***")
            .field("expires_at", &self.expires_at)
            .finish()
    }
}


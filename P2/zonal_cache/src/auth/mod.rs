//! Módulo `auth`: Layer 6 del Zonal Cache. Centraliza todo lo
//! relacionado a autenticación de requests entrantes.
//!
//! - `cookie.rs`   — parseo del header `Cookie` y construcción de
//!                   `Set-Cookie` para emitir/limpiar sesión.
//! - `middleware.rs` — `run_auth` con tres caminos (api-key, cookie,
//!                   Bearer) que decide si el request puede proceder.
//! - `handlers.rs` — endpoints `/zc-login` y `/zc-logout` que emiten
//!                   y borran el cookie de sesión.
//!
//! El handler principal del pipeline (`server::handler`) delega la
//! fase de auth a `middleware::run_auth`; los routers de `/zc-login` y
//! `/zc-logout` se montan en `server::mod`.

pub mod cookie;
pub mod handlers;
pub mod middleware;

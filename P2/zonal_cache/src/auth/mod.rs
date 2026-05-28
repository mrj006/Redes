//! Módulo `auth`: Layer 6 del Zonal Cache. Centraliza todo lo
//! relacionado a autenticación de requests entrantes.
//!
//! - `cookie.rs` — parseo del header `Cookie` (lectura del JWT que
//!                 el UI dejó en el browser; el cache no mintea ni
//!                 limpia cookies, eso es del UI).
//! - `middleware.rs` — `run_auth` con tres caminos (api-key, cookie,
//!                     Bearer) que decide si el request puede proceder.

pub mod cookie;
pub mod middleware;

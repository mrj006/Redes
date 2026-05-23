use reqwest::Client;
use serde_json::json;
use std::fmt;

use crate::error::domain_not_found::DomainNotFoundError;
use crate::error::node_api_unreachable::NodeApiUnreachableError;
use crate::models::domain_config::DomainConfig;
use crate::models::session_token::SessionToken;

/// Cliente HTTPS reutilizable para el Node.js API. Mantiene la URL
/// base, la api-key propia del Zonal Cache (`NODE_API_KEY`) y un pool
/// de conexiones de `reqwest::Client`. Stateless desde el punto de
/// vista del consumidor: no acumula nada y se comparte con `Arc` entre
/// tareas concurrentes sin necesidad de lock.
///
/// Expone cuatro métodos async, uno por cada endpoint del grupo
/// "cache" del Node API:
/// - `fetch_domain_config` → GET /api/cache/domains/:id/config
/// - `verify_api_key`     → POST /api/cache/auth/apikey
/// - `login`              → POST /api/cache/auth/login
/// - `verify_session`     → POST /api/cache/auth/validate
pub struct NodeApiClient {
    /// URL raíz del Node API, sin slash final. Ejemplo:
    /// `"https://config.zonal.vercel.app"`. Se concatena con cada path
    /// para formar la URL completa.
    base_url: String,

    /// API key propia del Zonal Cache, sembrada desde la variable de
    /// entorno `NODE_API_KEY`. Se envía en el header `x-api-key` de
    /// `fetch_domain_config`. Sensible: el `Debug` manual la redacta.
    api_key: String,

    /// Cliente HTTP reusable. Mantiene el pool de conexiones TCP/TLS.
    /// Construirlo una sola vez y reutilizarlo es ~10x más rápido que
    /// crear uno por request.
    http: Client,
}

/// `Debug` manual para redactar la api-key y evitar leaks accidentales
/// en logs si alguien hace `format!("{:?}", client)`.
impl fmt::Debug for NodeApiClient {
    fn fmt(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
        formatter
            .debug_struct("NodeApiClient")
            .field("base_url", &self.base_url)
            .field("api_key", &"***")
            .finish()
    }
}

impl NodeApiClient {
    /// Crea un cliente nuevo a partir de la URL base y la api-key del
    /// Zonal Cache. El `Client` de reqwest se construye con defaults
    /// (timeout de 30s, pool de 32 conexiones por host), suficientes
    /// para el demo.
    pub fn new(base_url: String, api_key: String) -> Self {
        Self {
            base_url,
            api_key,
            http: Client::new(),
        }
    }

    /// Pide al Node API la configuración completa de un dominio.
    ///
    /// Envía la api-key propia del Zonal Cache (`self.api_key`) en el
    /// header `x-api-key`. Maneja tres outcomes:
    /// - HTTP 200 → deserializa el body en `DomainConfig`
    /// - HTTP 404 → devuelve `DomainNotFoundError`
    /// - cualquier otro status, falla de red o body inválido →
    ///   `NodeApiUnreachableError`
    pub async fn fetch_domain_config(
        &self,
        domain_id: &str,
    ) -> Result<DomainConfig, std::io::Error> {
        let url = format!("{}/api/cache/domains/{}/config", self.base_url, domain_id);

        let response = self
            .http
            .get(&url)
            .header("x-api-key", &self.api_key)
            .send()
            .await
            .map_err(|error| NodeApiUnreachableError(error.to_string()))?;

        match response.status().as_u16() {
            200 => response.json::<DomainConfig>().await.map_err(|error| {
                NodeApiUnreachableError(format!("JSON parse failed: {}", error)).into()
            }),
            404 => Err(DomainNotFoundError(domain_id.to_string()).into()),
            status => {
                let body = response.text().await.unwrap_or_default();
                Err(NodeApiUnreachableError(format!(
                    "unexpected status {}, body: {}",
                    status, body
                ))
                .into())
            }
        }
    }

    /// Valida una api-key de cliente contra el Node API para un
    /// dominio dado. Reenvía la `client_api_key` recibida del cliente
    /// como header `x-api-key`. El Zonal Cache nunca compara api-keys
    /// localmente: siempre delega esta decisión al Node API.
    ///
    /// Outcomes:
    /// - HTTP 200 → `Ok(true)` (api-key válida)
    /// - HTTP 401 o 403 → `Ok(false)` (api-key inválida o sin acceso al dominio)
    /// - otro status o falla de red → `NodeApiUnreachableError`
    pub async fn verify_api_key(
        &self,
        client_api_key: &str,
        domain_id: &str,
    ) -> Result<bool, std::io::Error> {
        let url = format!("{}/api/cache/auth/apikey", self.base_url);
        let body = json!({ "domain_id": domain_id });

        let response = self
            .http
            .post(&url)
            .header("x-api-key", client_api_key)
            .json(&body)
            .send()
            .await
            .map_err(|error| NodeApiUnreachableError(error.to_string()))?;

        match response.status().as_u16() {
            200 => Ok(true),
            401 | 403 => Ok(false),
            status => Err(NodeApiUnreachableError(format!(
                "verify_api_key unexpected status {}",
                status
            ))
            .into()),
        }
    }

    /// Intercambia usuario + contraseña + dominio por un
    /// `SessionToken` emitido por el Node API. La password nunca se
    /// almacena en el Zonal Cache: viaja directo en el body de esta
    /// llamada y se descarta una vez enviada.
    ///
    /// Outcomes:
    /// - HTTP 200 → `Ok(SessionToken { token, expires_at })`
    /// - HTTP 401 o 403 → `NodeApiUnreachableError("invalid credentials")`
    /// - otro status o falla de red → `NodeApiUnreachableError`
    pub async fn login(
        &self,
        username: &str,
        password: &str,
        domain_id: &str,
    ) -> Result<SessionToken, std::io::Error> {
        let url = format!("{}/api/cache/auth/login", self.base_url);
        let body = json!({
            "username": username,
            "password": password,
            "domain_id": domain_id,
        });

        let response = self
            .http
            .post(&url)
            .json(&body)
            .send()
            .await
            .map_err(|error| NodeApiUnreachableError(error.to_string()))?;

        match response.status().as_u16() {
            200 => response.json::<SessionToken>().await.map_err(|error| {
                NodeApiUnreachableError(format!("login JSON parse failed: {}", error)).into()
            }),
            401 | 403 => {
                Err(NodeApiUnreachableError("invalid credentials".to_string()).into())
            }
            status => Err(NodeApiUnreachableError(format!(
                "login unexpected status {}",
                status
            ))
            .into()),
        }
    }

    /// Verifica con el Node API si un token de sesión sigue siendo
    /// válido para un dominio. El token se envía en el header
    /// `Authorization: Bearer ...`. Layer 6 (auth middleware) llama
    /// este método en cada request autenticado con cookie, sin caché
    /// local: logout es instantáneo.
    ///
    /// Outcomes:
    /// - HTTP 200 → `Ok(true)`
    /// - HTTP 401 o 403 → `Ok(false)`
    /// - otro status o falla de red → `NodeApiUnreachableError`
    pub async fn verify_session(
        &self,
        session_token: &str,
        domain_id: &str,
    ) -> Result<bool, std::io::Error> {
        let url = format!("{}/api/cache/auth/validate", self.base_url);
        let body = json!({ "domain_id": domain_id });
        let auth_header = format!("Bearer {}", session_token);

        let response = self
            .http
            .post(&url)
            .header("Authorization", auth_header)
            .json(&body)
            .send()
            .await
            .map_err(|error| NodeApiUnreachableError(error.to_string()))?;

        match response.status().as_u16() {
            200 => Ok(true),
            401 | 403 => Ok(false),
            status => Err(NodeApiUnreachableError(format!(
                "verify_session unexpected status {}",
                status
            ))
            .into()),
        }
    }
}

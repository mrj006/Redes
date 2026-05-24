/**
 * Middleware de autenticación por API key para rutas consumidas por los Zonal Caches.
 *
 * Entrada:  req.headers['x-api-key'] {string} — valor de la API key
 *           req.params.domain_id {string} — dominio para el que se autentica
 *           (o req.body.domain_id si el endpoint recibe domain_id en el body)
 * Proceso:  Llama a apikeyService.validateApiKey(value, domain_id) que verifica en Firestore
 *           que la key exista, esté activa y cubra el dominio solicitado.
 *           Si es válida, coloca req.apikey = { key_id, domain_ids } para los handlers.
 * Salida:   Llama next() si la key es válida; responde 401/403 según el error.
 */

const { validateApiKey } = require('../services/apikeyService');

async function apiKeyAuth(req, res, next) {
  const value = req.headers['x-api-key'];
  if (!value) {
    return res.status(401).json({ error: 'Missing x-api-key header' });
  }

  const domain_id = req.params.domain_id || req.body.domain_id;
  if (!domain_id) {
    return res.status(400).json({ error: 'domain_id is required' });
  }

  try {
    const key = await validateApiKey(value, domain_id);
    req.apikey = { key_id: key.id, domain_ids: key.domain_ids };
    next();
  } catch (err) {
    return res.status(err.status || 401).json({ error: err.message });
  }
}

module.exports = apiKeyAuth;

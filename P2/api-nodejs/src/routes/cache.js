/**
 * Rutas para los Zonal Caches (Rust).
 * Estos endpoints son llamados internamente por los cachés, no por la UI.
 * Usan autenticación por API key (x-api-key) o validación de tokens de sesión.
 *
 * POST /api/cache/auth/apikey          — valida una API key para un dominio
 * POST /api/cache/auth/login           — autentica usuario y emite token de sesión
 * POST /api/cache/auth/validate        — valida un token de sesión existente
 * GET  /api/cache/domains/:domain_id/config — devuelve configuración completa del dominio
 */

const { Router } = require('express');
const { body, validationResult } = require('express-validator');
const apikeyService = require('../services/apikeyService');
const userService = require('../services/userService');
const domainService = require('../services/domainService');
const urlService = require('../services/urlService');
const { signCacheToken, verifyCacheToken } = require('../services/sessionService');

const router = Router();

/**
 * Entrada:  header x-api-key {string}, body { domain_id }
 * Proceso:  Busca la key en Firestore, verifica active=true y que domain_id esté autorizado
 * Salida:   200 { valid: true, domain_id }  |  401/403 { error }
 */
router.post(
  '/auth/apikey',
  [body('domain_id').isString().notEmpty()],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const value = req.headers['x-api-key'];
    if (!value) return res.status(401).json({ error: 'Missing x-api-key header' });

    try {
      await apikeyService.validateApiKey(value, req.body.domain_id);
      res.json({ valid: true, domain_id: req.body.domain_id });
    } catch (err) {
      res.status(err.status || 401).json({ valid: false, error: err.message });
    }
  }
);

/**
 * Entrada:  body { username, password, domain_id }
 * Proceso:  Verifica credenciales con bcrypt, comprueba que el usuario tenga acceso al dominio,
 *           emite JWT de sesión con claim type="cache_session" y TTL de 1h
 * Salida:   200 { token, expires_at }  |  401 { error }
 */
router.post(
  '/auth/login',
  [
    body('username').isString().notEmpty(),
    body('password').isString().notEmpty(),
    body('domain_id').isString().notEmpty(),
  ],
  async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { username, password, domain_id } = req.body;
    try {
      const user = await userService.verifyCredentials(username, password);

      if (!user.domain_ids || !user.domain_ids.includes(domain_id)) {
        return res.status(403).json({ error: 'User not authorized for this domain' });
      }

      const result = signCacheToken(username, domain_id);
      res.json(result);
    } catch (err) {
      res.status(err.status || 401).json({ error: err.message });
    }
  }
);

/**
 * Entrada:  header Authorization: Bearer <token>, body { domain_id }
 * Proceso:  Verifica firma JWT con JWT_CACHE_SECRET, comprueba claim type="cache_session"
 *           y que el domain_id coincida con el del token
 * Salida:   200 { valid: true }  |  401 { valid: false, error }
 */
router.post(
  '/auth/validate',
  [body('domain_id').isString().notEmpty()],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ valid: false, error: 'Missing Authorization header' });
    }

    const token = authHeader.slice(7);
    try {
      verifyCacheToken(token, req.body.domain_id);
      res.json({ valid: true });
    } catch (err) {
      res.status(err.status || 401).json({ valid: false, error: err.message });
    }
  }
);

/**
 * Entrada:  header x-api-key {string}, params.domain_id
 * Proceso:  Valida la API key, lee el dominio de Firestore, recupera todas sus URLs,
 *           devuelve la configuración completa en una sola respuesta para que el Zonal Cache
 *           pueda deserializarla como Vec<UrlConfig> sin múltiples llamadas
 * Salida:   200 { domain_id, name, max_size_mb, urls: [{ url_id, pattern, ttl_secs, policy, extensions }] }
 *           401/403 si la key no es válida  |  404 si el dominio no existe
 */
router.get('/domains/:domain_id/config', async (req, res, next) => {
  const value = req.headers['x-api-key'];
  if (!value) return res.status(401).json({ error: 'Missing x-api-key header' });

  const { domain_id } = req.params;

  try {
    await apikeyService.validateApiKey(value, domain_id);
  } catch (err) {
    return res.status(err.status || 401).json({ error: err.message });
  }

  try {
    const domain = await domainService.getDomain(domain_id);
    if (!domain) return res.status(404).json({ error: 'Domain not found' });

    const urls = await urlService.listUrls(domain_id);

    res.json({
      domain_id,
      name: domain.name,
      max_size_mb: domain.max_size_mb,
      urls,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

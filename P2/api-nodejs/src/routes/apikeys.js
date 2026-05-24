/**
 * Rutas CRUD para API keys.
 * Todos los endpoints requieren JWT de UI (middleware jwtAuth).
 *
 * GET    /api/apikeys
 * POST   /api/apikeys
 * DELETE /api/apikeys/:key_id
 */

const { Router } = require('express');
const { validationResult } = require('express-validator');
const jwtAuth = require('../middleware/jwtAuth');
const { createApiKeyRules } = require('../models/apikey');
const apikeyService = require('../services/apikeyService');

const router = Router();

router.use(jwtAuth);

/**
 * Entrada:  JWT válido
 * Proceso:  Lista todas las API keys con value truncado (solo preview)
 * Salida:   200 [{ key_id, value_preview, active, domain_ids }]
 */
router.get('/', async (req, res, next) => {
  try {
    const keys = await apikeyService.listApiKeys();
    res.json(keys);
  } catch (err) {
    next(err);
  }
});

/**
 * Entrada:  body { domain_ids }
 * Proceso:  Genera key_id y value con formato "sk_<domain>_<hex>", escribe en Firestore
 * Salida:   201 { key_id, value, active, domain_ids } — value completo, solo aquí
 */
router.post('/', createApiKeyRules, async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const key = await apikeyService.createApiKey(req.body.domain_ids);
    res.status(201).json(key);
  } catch (err) {
    next(err);
  }
});

/**
 * Entrada:  params.key_id
 * Proceso:  Marca la key como inactiva en Firestore (soft delete)
 * Salida:   200 { message: "deleted" }
 */
router.delete('/:key_id', async (req, res, next) => {
  try {
    await apikeyService.deleteApiKey(req.params.key_id);
    res.json({ message: 'deleted' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

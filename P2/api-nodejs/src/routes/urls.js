/**
 * Rutas CRUD para URLs dentro de un dominio.
 * Todos los endpoints requieren JWT de UI (middleware jwtAuth).
 * Se montan sobre /api/domains en app.js, por lo que el path completo es:
 *
 * GET    /api/domains/:domain_id/urls
 * POST   /api/domains/:domain_id/urls
 * GET    /api/domains/:domain_id/urls/:url_id
 * PUT    /api/domains/:domain_id/urls/:url_id
 * DELETE /api/domains/:domain_id/urls/:url_id
 */

const { Router } = require('express');
const { validationResult } = require('express-validator');
const jwtAuth = require('../middleware/jwtAuth');
const { createUrlRules, updateUrlRules } = require('../models/url');
const urlService = require('../services/urlService');

const router = Router();

router.use(jwtAuth);

/**
 * Entrada:  params.domain_id
 * Proceso:  Lista todas las URLs de la subcolección del dominio
 * Salida:   200 [{ url_id, pattern, ttl_secs, policy, extensions }]
 */
router.get('/:domain_id/urls', async (req, res, next) => {
  try {
    const urls = await urlService.listUrls(req.params.domain_id);
    res.json(urls);
  } catch (err) {
    next(err);
  }
});

/**
 * Entrada:  params.domain_id, body { pattern, ttl_secs, policy, extensions }
 * Proceso:  Valida la policy y las extensiones, crea la URL en Firestore
 * Salida:   201 { url_id, pattern, ttl_secs, policy, extensions }
 */
router.post('/:domain_id/urls', createUrlRules, async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const url = await urlService.createUrl(req.params.domain_id, req.body);
    res.status(201).json(url);
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: err.message });
    next(err);
  }
});

/**
 * Entrada:  params.domain_id, params.url_id
 * Proceso:  Lee la URL de Firestore
 * Salida:   200 { url_id, pattern, ttl_secs, policy, extensions }  |  404
 */
router.get('/:domain_id/urls/:url_id', async (req, res, next) => {
  try {
    const url = await urlService.getUrl(req.params.domain_id, req.params.url_id);
    if (!url) return res.status(404).json({ error: 'URL not found' });
    res.json(url);
  } catch (err) {
    next(err);
  }
});

/**
 * Entrada:  params.domain_id, params.url_id, body { pattern?, ttl_secs?, policy?, extensions? }
 * Proceso:  Actualiza los campos presentes en Firestore
 * Salida:   200 { url_id, ...campos actualizados }
 */
router.put('/:domain_id/urls/:url_id', updateUrlRules, async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const result = await urlService.updateUrl(req.params.domain_id, req.params.url_id, req.body);
    res.json(result);
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: err.message });
    next(err);
  }
});

/**
 * Entrada:  params.domain_id, params.url_id
 * Proceso:  Elimina la URL de Firestore
 * Salida:   200 { message: "deleted" }
 */
router.delete('/:domain_id/urls/:url_id', async (req, res, next) => {
  try {
    await urlService.deleteUrl(req.params.domain_id, req.params.url_id);
    res.json({ message: 'deleted' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

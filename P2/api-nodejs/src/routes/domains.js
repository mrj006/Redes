/**
 * Rutas CRUD para dominios + verificación TXT.
 * Todos los endpoints requieren JWT de UI (middleware jwtAuth).
 *
 * GET    /api/domains
 * POST   /api/domains
 * GET    /api/domains/:domain_id
 * DELETE /api/domains/:domain_id
 * POST   /api/domains/:domain_id/verify
 *
 * Nota: no hay PUT de domain porque la cuota max_size_mb vive por URL
 * ahora. Si hace falta cambiar la cuota, se actualiza el url doc, no el
 * domain doc.
 */

const { Router } = require('express');
const { validationResult } = require('express-validator');
const jwtAuth = require('../middleware/jwtAuth');
const { createDomainRules } = require('../models/domain');
const domainService = require('../services/domainService');

const router = Router();

router.use(jwtAuth);

/**
 * Entrada:  JWT válido en Authorization header
 * Proceso:  Lista todos los dominios en Firestore
 * Salida:   200 [{ domain_id, name, verified, txt_record }]
 */
router.get('/', async (req, res, next) => {
  try {
    const domains = await domainService.listDomains();
    res.json(domains);
  } catch (err) {
    next(err);
  }
});

/**
 * Entrada:  body { name }
 * Proceso:  Crea el dominio con txt_record generado y verified=false
 * Salida:   201 { domain_id, name, txt_record, verified }
 */
router.post('/', createDomainRules, async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const { name } = req.body;
    const domain = await domainService.createDomain(name);
    res.status(201).json(domain);
  } catch (err) {
    next(err);
  }
});

/**
 * Entrada:  params.domain_id
 * Proceso:  Obtiene el dominio de Firestore
 * Salida:   200 { domain_id, name, txt_record, verified }  |  404
 */
router.get('/:domain_id', async (req, res, next) => {
  try {
    const domain = await domainService.getDomain(req.params.domain_id);
    if (!domain) return res.status(404).json({ error: 'Domain not found' });
    res.json(domain);
  } catch (err) {
    next(err);
  }
});

/**
 * Entrada:  params.domain_id
 * Proceso:  Elimina el dominio y todas sus URLs en Firestore
 * Salida:   200 { message: "deleted" }
 */
router.delete('/:domain_id', async (req, res, next) => {
  try {
    await domainService.deleteDomain(req.params.domain_id);
    res.json({ message: 'deleted' });
  } catch (err) {
    next(err);
  }
});

/**
 * Entrada:  params.domain_id
 * Proceso:  Realiza DNS TXT lookup y compara con el txt_record almacenado
 * Salida:   200 { verified: true }  |  400 { error } si TXT no coincide  |  404 si no existe
 */
router.post('/:domain_id/verify', async (req, res, next) => {
  try {
    await domainService.verifyDomain(req.params.domain_id);
    res.json({ verified: true });
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: err.message });
    if (err.status === 400) return res.status(400).json({ error: err.message });
    next(err);
  }
});

module.exports = router;

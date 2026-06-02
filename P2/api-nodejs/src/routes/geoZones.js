/**
 * Rutas CRUD para las geo zones (país → Zonal Cache).
 * Todos los endpoints requieren JWT de UI (middleware jwtAuth).
 *
 * GET    /api/geo/zones
 * POST   /api/geo/zones
 * PUT    /api/geo/zones/:id
 * DELETE /api/geo/zones/:id
 *
 * NOTA: este router se monta en /api/geo ANTES que el router de lookup
 * (geo.js, que tiene /:ip) en app.js. Sin ese orden, Express interpretaría
 * "zones" como un parámetro :ip y devolvería 400.
 */

const { Router } = require('express');
const { validationResult } = require('express-validator');
const jwtAuth = require('../middleware/jwtAuth');
const { createGeoZoneRules, updateGeoZoneRules } = require('../models/geoZone');
const geoZoneService = require('../services/geoZoneService');

const router = Router();

router.use('/zones', jwtAuth);

/**
 * Entrada:  JWT válido
 * Proceso:  Lista todas las geo zones de Firestore
 * Salida:   200 [{ id, country_code, country_name, cache_url, algorithm }]
 */
router.get('/zones', async (req, res, next) => {
  try {
    const zones = await geoZoneService.listZones();
    res.json(zones);
  } catch (err) {
    next(err);
  }
});

/**
 * Entrada:  body { country_code, country_name, cache_url, algorithm? }
 * Proceso:  Valida payload, normaliza country_code a mayúsculas, persiste en Firestore.
 *           algorithm default = "LRU" si no viene.
 * Salida:   201 { id, country_code, country_name, cache_url, algorithm }
 *           400 si validación falla  |  409 si ya existe zona para ese país
 */
router.post('/zones', createGeoZoneRules, async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const zone = await geoZoneService.createZone(req.body);
    res.status(201).json(zone);
  } catch (err) {
    if (err.status === 409) return res.status(409).json({ error: err.message });
    next(err);
  }
});

/**
 * Entrada:  params.id, body { country_name?, cache_url?, algorithm? }
 * Proceso:  El country_code/id es inmutable. Actualiza solo los campos presentes.
 * Salida:   200 { id, country_code, country_name, cache_url, algorithm }
 *           400 si validación falla  |  404 si la zona no existe
 */
router.put('/zones/:id', updateGeoZoneRules, async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const id = req.params.id.toUpperCase();
    const zone = await geoZoneService.updateZone(id, req.body);
    res.json(zone);
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: err.message });
    next(err);
  }
});

/**
 * Entrada:  params.id
 * Proceso:  Elimina la zona. Si no existe, 404.
 * Salida:   200 { success: true }  |  404 si no existe
 */
router.delete('/zones/:id', async (req, res, next) => {
  try {
    const id = req.params.id.toUpperCase();
    await geoZoneService.deleteZone(id);
    res.json({ success: true });
  } catch (err) {
    if (err.status === 404) return res.status(404).json({ error: err.message });
    next(err);
  }
});

module.exports = router;

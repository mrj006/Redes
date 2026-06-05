/**
 * Rutas CRUD para overrides de ip2city (IP → país).
 * Todos los endpoints requieren JWT de UI (middleware jwtAuth).
 *
 * GET    /api/ip2city          — lista overrides/cache
 * POST   /api/ip2city          — crea/sobreescribe { ip, country, code }
 * DELETE /api/ip2city/:ip      — elimina un override
 *
 * Permite forzar el país de una IP para demostrar el geo-routing del DNS
 * Interceptor (geoService lee ip2city antes que el MMDB).
 */

const { Router } = require('express');
const net = require('net');
const { body, validationResult } = require('express-validator');
const jwtAuth = require('../middleware/jwtAuth');
const ip2cityService = require('../services/ip2cityService');

const router = Router();

router.use(jwtAuth);

const createRules = [
  body('ip').custom((value) => net.isIP(value) !== 0).withMessage('ip must be a valid IPv4/IPv6'),
  body('country').isString().notEmpty(),
  body('code').isString().isLength({ min: 2, max: 2 }).isAlpha().withMessage('code must be 2 letters'),
];

/**
 * Salida: 200 [{ id, IP, Country, Code }]
 */
router.get('/', async (req, res, next) => {
  try {
    res.json(await ip2cityService.listOverrides());
  } catch (err) {
    next(err);
  }
});

/**
 * Entrada: body { ip, country, code }
 * Salida:  201 { IP, Country, Code }
 */
router.post('/', createRules, async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const created = await ip2cityService.setOverride(req.body);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

/**
 * Entrada: params.ip
 * Salida:  200 { success: true }  |  404 si no existe
 */
router.delete('/:ip', async (req, res, next) => {
  try {
    await ip2cityService.deleteOverride(req.params.ip);
    res.json({ success: true });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

module.exports = router;

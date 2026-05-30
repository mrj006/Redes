/**
 * Validadores express-validator para el modelo Domain.
 * El campo max_size_mb vive ahora por URL, no por dominio (ver models/url.js).
 * Por eso solo queda la regla para createDomainRules: el dominio se crea con
 * un nombre y la subcolección /urls maneja todo lo de cuota + auth por regla.
 */

const { body } = require('express-validator');

const createDomainRules = [
  body('name')
    .isString().withMessage('name must be a string')
    .notEmpty().withMessage('name is required')
    .matches(/^[a-z0-9.-]+$/).withMessage('name must be a valid hostname'),
];

module.exports = { createDomainRules };

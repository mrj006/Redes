/**
 * Validadores express-validator para el modelo GeoZone.
 * Una geo zone mapea un código de país (ISO 3166-1 alpha-2) a la URL
 * de un Zonal Cache. El DNS Interceptor las usa para enrutar al caché
 * geográficamente más cercano al cliente.
 */

const { body } = require('express-validator');

const VALID_ALGORITHMS = ['LRU', 'LFU', 'FIFO', 'MRU', 'Random'];

const createGeoZoneRules = [
  body('country_code')
    .isString().withMessage('country_code must be a string')
    .isLength({ min: 2, max: 2 }).withMessage('country_code must be exactly 2 letters')
    .isAlpha().withMessage('country_code must contain only letters'),
  body('country_name')
    .isString().withMessage('country_name must be a string')
    .notEmpty().withMessage('country_name is required'),
  body('cache_url')
    .isString().withMessage('cache_url must be a string')
    .notEmpty().withMessage('cache_url is required'),
  body('algorithm')
    .optional()
    .isIn(VALID_ALGORITHMS)
    .withMessage(`algorithm must be one of: ${VALID_ALGORITHMS.join(', ')}`),
];

const updateGeoZoneRules = [
  body('country_name').optional().isString().notEmpty(),
  body('cache_url').optional().isString().notEmpty(),
  body('algorithm').optional().isIn(VALID_ALGORITHMS)
    .withMessage(`algorithm must be one of: ${VALID_ALGORITHMS.join(', ')}`),
];

module.exports = { createGeoZoneRules, updateGeoZoneRules, VALID_ALGORITHMS };

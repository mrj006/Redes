/**
 * Validadores express-validator para el modelo Url.
 * max_size_mb y auth viven por URL (cada regla tiene su propia cuota de
 * disco + lista de métodos de auth permitidos).
 */

const { body } = require('express-validator');

const VALID_POLICIES = ['LRU', 'LFU', 'FIFO', 'MRU', 'Random'];
const VALID_AUTH = ['apikey', 'user-pass'];

const createUrlRules = [
  body('pattern')
    .isString().withMessage('pattern must be a string')
    .notEmpty().withMessage('pattern is required'),
  body('ttl_secs')
    .isInt({ min: 1 }).withMessage('ttl_secs must be a positive integer'),
  body('policy')
    .isIn(VALID_POLICIES).withMessage(`policy must be one of: ${VALID_POLICIES.join(', ')}`),
  body('extensions')
    .isArray({ min: 1 }).withMessage('extensions must be a non-empty array'),
  body('extensions.*')
    .isString().withMessage('each extension must be a string'),
  body('max_size_mb')
    .isInt({ min: 1 }).withMessage('max_size_mb must be a positive integer'),
  body('auth')
    .isArray().withMessage('auth must be an array (empty = public URL)'),
  body('auth.*')
    .isIn(VALID_AUTH).withMessage(`each auth value must be one of: ${VALID_AUTH.join(', ')}`),
];

const updateUrlRules = [
  body('pattern').optional().isString(),
  body('ttl_secs').optional().isInt({ min: 1 }),
  body('policy').optional().isIn(VALID_POLICIES)
    .withMessage(`policy must be one of: ${VALID_POLICIES.join(', ')}`),
  body('extensions').optional().isArray({ min: 1 }),
  body('extensions.*').optional().isString(),
  body('max_size_mb').optional().isInt({ min: 1 }),
  body('auth').optional().isArray(),
  body('auth.*').optional().isIn(VALID_AUTH),
];

module.exports = { createUrlRules, updateUrlRules };

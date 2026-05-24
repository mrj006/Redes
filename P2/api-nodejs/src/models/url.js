/**
 * Validadores express-validator para el modelo Url.
 */

const { body } = require('express-validator');

const VALID_POLICIES = ['LRU', 'LFU', 'FIFO', 'MRU', 'Random'];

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
];

const updateUrlRules = [
  body('pattern').optional().isString(),
  body('ttl_secs').optional().isInt({ min: 1 }),
  body('policy').optional().isIn(VALID_POLICIES)
    .withMessage(`policy must be one of: ${VALID_POLICIES.join(', ')}`),
  body('extensions').optional().isArray({ min: 1 }),
  body('extensions.*').optional().isString(),
];

module.exports = { createUrlRules, updateUrlRules };

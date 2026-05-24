/**
 * Validadores express-validator para el modelo ApiKey.
 */

const { body } = require('express-validator');

const createApiKeyRules = [
  body('domain_ids')
    .isArray({ min: 1 }).withMessage('domain_ids must be a non-empty array'),
  body('domain_ids.*')
    .isString().withMessage('each domain_id must be a string'),
];

module.exports = { createApiKeyRules };

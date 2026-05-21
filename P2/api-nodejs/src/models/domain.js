/**
 * Validadores express-validator para el modelo Domain.
 * Se importan en los routers para validar el body antes de llamar al servicio.
 */

const { body } = require('express-validator');

const createDomainRules = [
  body('name')
    .isString().withMessage('name must be a string')
    .notEmpty().withMessage('name is required')
    .matches(/^[a-z0-9.-]+$/).withMessage('name must be a valid hostname'),
  body('max_size_mb')
    .isInt({ min: 1 }).withMessage('max_size_mb must be a positive integer'),
];

const updateDomainRules = [
  body('max_size_mb')
    .isInt({ min: 1 }).withMessage('max_size_mb must be a positive integer'),
];

module.exports = { createDomainRules, updateDomainRules };

/**
 * Validadores express-validator para el modelo User.
 */

const { body } = require('express-validator');

const createUserRules = [
  body('username')
    .isString().withMessage('username must be a string')
    .notEmpty().withMessage('username is required')
    .matches(/^[a-z0-9_-]+$/i).withMessage('username may only contain letters, numbers, _ and -'),
  body('password')
    .isString().withMessage('password must be a string')
    .isLength({ min: 8 }).withMessage('password must be at least 8 characters'),
  body('domain_ids')
    .optional()
    .isArray().withMessage('domain_ids must be an array'),
];

const updateUserRules = [
  body('password')
    .optional()
    .isString()
    .isLength({ min: 8 }).withMessage('password must be at least 8 characters'),
  body('active')
    .optional()
    .isBoolean().withMessage('active must be boolean'),
  body('domain_ids')
    .optional()
    .isArray().withMessage('domain_ids must be an array'),
];

const loginRules = [
  body('username').isString().notEmpty(),
  body('password').isString().notEmpty(),
];

module.exports = { createUserRules, updateUserRules, loginRules };

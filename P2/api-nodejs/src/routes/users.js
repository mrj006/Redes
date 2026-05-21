/**
 * Rutas CRUD para usuarios del sistema (panel admin).
 * Todos los endpoints requieren JWT de UI (middleware jwtAuth).
 *
 * GET    /api/users
 * POST   /api/users
 * PUT    /api/users/:username
 * DELETE /api/users/:username
 */

const { Router } = require('express');
const { validationResult } = require('express-validator');
const jwtAuth = require('../middleware/jwtAuth');
const { createUserRules, updateUserRules } = require('../models/user');
const userService = require('../services/userService');

const router = Router();

router.use(jwtAuth);

/**
 * Entrada:  JWT válido
 * Proceso:  Lista todos los usuarios sin exponer password_hash
 * Salida:   200 [{ username, active, domain_ids }]
 */
router.get('/', async (req, res, next) => {
  try {
    const users = await userService.listUsers();
    res.json(users);
  } catch (err) {
    next(err);
  }
});

/**
 * Entrada:  body { username, password, domain_ids? }
 * Proceso:  Hashea password y crea el usuario en Firestore
 * Salida:   201 { username, active }
 */
router.post('/', createUserRules, async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const { username, password, domain_ids } = req.body;
    const user = await userService.createUser(username, password, domain_ids || []);
    res.status(201).json(user);
  } catch (err) {
    next(err);
  }
});

/**
 * Entrada:  params.username, body { password?, active?, domain_ids? }
 * Proceso:  Actualiza los campos presentes; si viene password lo hashea
 * Salida:   200 { username, ...campos actualizados }
 */
router.put('/:username', updateUserRules, async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const result = await userService.updateUser(req.params.username, req.body);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

/**
 * Entrada:  params.username
 * Proceso:  Elimina el usuario de Firestore
 * Salida:   200 { message: "deleted" }
 */
router.delete('/:username', async (req, res, next) => {
  try {
    await userService.deleteUser(req.params.username);
    res.json({ message: 'deleted' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

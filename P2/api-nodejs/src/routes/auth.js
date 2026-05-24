/**
 * Rutas de autenticación para la UI.
 * Endpoints públicos (sin middleware JWT).
 *
 * POST /api/auth/register — crea un nuevo usuario
 * POST /api/auth/login    — autentica y emite JWT
 * POST /api/auth/logout   — stateless, el cliente descarta el token
 */

const { Router } = require('express');
const { validationResult } = require('express-validator');
const { createUserRules, loginRules } = require('../models/user');
const userService = require('../services/userService');
const { signUIToken } = require('../services/sessionService');

const router = Router();

/**
 * Entrada:  body { username, password }
 * Proceso:  Valida los campos, crea el usuario con password hasheado
 * Salida:   201 { username, active }
 */
router.post('/register', createUserRules, async (req, res, next) => {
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
 * Entrada:  body { username, password }
 * Proceso:  Verifica credenciales con bcrypt, emite JWT firmado con JWT_SECRET
 * Salida:   200 { token }  |  401 { error }
 */
router.post('/login', loginRules, async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const { username, password } = req.body;
    await userService.verifyCredentials(username, password);
    const token = signUIToken(username);
    res.json({ token });
  } catch (err) {
    if (err.status === 401) return res.status(401).json({ error: err.message });
    next(err);
  }
});

/**
 * Entrada:  header Authorization: Bearer <token> (opcional — operación stateless)
 * Proceso:  El cliente debe descartar el token; el servidor no mantiene lista de revocación
 * Salida:   200 { message: "ok" }
 */
router.post('/logout', (req, res) => {
  res.json({ message: 'ok' });
});

module.exports = router;

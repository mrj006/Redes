/**
 * Middleware de autenticación JWT para rutas de la UI.
 *
 * Entrada:  req.headers.authorization {string} — "Bearer <token>"
 * Proceso:  Extrae el token del header, lo verifica con JWT_SECRET mediante
 *           sessionService.verifyUIToken(). Si es válido, coloca req.user = { username }
 *           para que los handlers puedan identificar al usuario autenticado.
 * Salida:   Llama next() si el token es válido; responde 401 si no lo es.
 */

const { verifyUIToken } = require('../services/sessionService');

function jwtAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid Authorization header' });
  }

  const token = authHeader.slice(7);
  try {
    const payload = verifyUIToken(token);
    req.user = { username: payload.sub };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

module.exports = jwtAuth;

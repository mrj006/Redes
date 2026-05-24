/**
 * Emisión y validación de tokens JWT para dos contextos:
 *   1. Sesiones de UI (8h) — firmadas con JWT_SECRET
 *   2. Sesiones de caché zonal (1h) — firmadas con JWT_CACHE_SECRET, claim type="cache_session"
 *
 * Usar secrets distintos impide que un token de caché se use en endpoints de administración.
 */

const jwt = require('jsonwebtoken');

/**
 * Entrada:  username {string}
 * Proceso:  Firma un JWT con JWT_SECRET y duración JWT_EXPIRES_IN (default 8h).
 *           Payload incluye { sub: username }.
 * Salida:   {string} token JWT listo para enviar al cliente UI
 */
function signUIToken(username) {
  return jwt.sign(
    { sub: username },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
  );
}

/**
 * Entrada:  token {string} — JWT recibido en el header Authorization: Bearer
 * Proceso:  Verifica la firma con JWT_SECRET y decodifica el payload.
 * Salida:   {object} payload decodificado { sub, iat, exp }
 *           Lanza JsonWebTokenError o TokenExpiredError si el token es inválido
 */
function verifyUIToken(token) {
  return jwt.verify(token, process.env.JWT_SECRET);
}

/**
 * Entrada:  username {string}, domain_id {string}
 * Proceso:  Firma un JWT con JWT_CACHE_SECRET y duración JWT_CACHE_EXPIRES_IN (default 1h).
 *           Payload incluye { sub: username, type: "cache_session", domain_id }.
 * Salida:   {object} { token {string}, expires_at {number} unix timestamp de expiración }
 */
function signCacheToken(username, domain_id) {
  const expiresIn = process.env.JWT_CACHE_EXPIRES_IN || '1h';
  const token = jwt.sign(
    { sub: username, type: 'cache_session', domain_id },
    process.env.JWT_CACHE_SECRET,
    { expiresIn }
  );
  const decoded = jwt.decode(token);
  return { token, expires_at: decoded.exp };
}

/**
 * Entrada:  token {string} — JWT de sesión de caché
 *           domain_id {string} — dominio esperado en el claim
 * Proceso:  Verifica firma con JWT_CACHE_SECRET, comprueba que type === "cache_session"
 *           y que el domain_id del payload coincide con el solicitado.
 * Salida:   {object} payload decodificado si todo es válido
 *           Lanza Error 401 si el token es inválido, expirado o no corresponde al dominio
 */
function verifyCacheToken(token, domain_id) {
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_CACHE_SECRET);
  } catch {
    const err = new Error('Invalid or expired cache session token');
    err.status = 401;
    throw err;
  }

  if (payload.type !== 'cache_session' || payload.domain_id !== domain_id) {
    const err = new Error('Token not valid for this domain');
    err.status = 401;
    throw err;
  }

  return payload;
}

module.exports = { signUIToken, verifyUIToken, signCacheToken, verifyCacheToken };

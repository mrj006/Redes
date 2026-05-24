/**
 * Pruebas unitarias para sessionService.
 * Se usan secrets de prueba inyectados como env vars.
 */

process.env.JWT_SECRET = 'test-ui-secret-32chars-minimum!!';
process.env.JWT_CACHE_SECRET = 'test-cache-secret-32chars-min!!!';
process.env.JWT_EXPIRES_IN = '8h';
process.env.JWT_CACHE_EXPIRES_IN = '1h';

const { signUIToken, verifyUIToken, signCacheToken, verifyCacheToken } = require('../../src/services/sessionService');

describe('UI tokens', () => {
  test('signUIToken emite un token que verifyUIToken puede verificar', () => {
    const token = signUIToken('admin');
    const payload = verifyUIToken(token);
    expect(payload.sub).toBe('admin');
  });

  test('verifyUIToken lanza error con token manipulado', () => {
    const token = signUIToken('admin');
    expect(() => verifyUIToken(token + 'x')).toThrow();
  });
});

describe('Cache tokens', () => {
  test('signCacheToken emite token con claim type="cache_session" y domain_id', () => {
    const { token, expires_at } = signCacheToken('admin', 'apache-local');
    expect(token).toBeDefined();
    expect(expires_at).toBeGreaterThan(Date.now() / 1000);

    const payload = verifyCacheToken(token, 'apache-local');
    expect(payload.type).toBe('cache_session');
    expect(payload.domain_id).toBe('apache-local');
    expect(payload.sub).toBe('admin');
  });

  test('verifyCacheToken lanza 401 si el token es para otro dominio', () => {
    const { token } = signCacheToken('admin', 'dominio-a');
    expect(() => verifyCacheToken(token, 'dominio-b')).toThrow(expect.objectContaining({ status: 401 }));
  });

  test('verifyCacheToken lanza 401 con token UI (firmado con secret distinto)', () => {
    const uiToken = signUIToken('admin');
    expect(() => verifyCacheToken(uiToken, 'apache-local')).toThrow(expect.objectContaining({ status: 401 }));
  });

  test('verifyCacheToken lanza 401 con token vacío', () => {
    expect(() => verifyCacheToken('', 'apache-local')).toThrow();
  });
});

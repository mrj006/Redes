/**
 * Pruebas de integración ligera para rutas /api/cache.
 * Servicios mockeados: apikeyService, userService, domainService, urlService, sessionService.
 */

process.env.JWT_SECRET = 'test-ui-secret-32chars-minimum!!';
process.env.JWT_CACHE_SECRET = 'test-cache-secret-32chars-min!!!';

jest.mock('../../src/services/apikeyService');
jest.mock('../../src/services/userService');
jest.mock('../../src/services/domainService');
jest.mock('../../src/services/urlService');
jest.mock('../../src/services/sessionService');
jest.mock('../../src/config/firebase', () => ({ db: {} }));

const request = require('supertest');
const app = require('../../src/app');
const apikeyService = require('../../src/services/apikeyService');
const userService = require('../../src/services/userService');
const domainService = require('../../src/services/domainService');
const urlService = require('../../src/services/urlService');
const sessionService = require('../../src/services/sessionService');

beforeEach(() => jest.clearAllMocks());

describe('POST /api/cache/auth/apikey', () => {
  test('200 { valid: true } con key y domain_id válidos', async () => {
    apikeyService.validateApiKey.mockResolvedValue({ id: 'key-1', domain_ids: ['apache-local'] });

    const res = await request(app)
      .post('/api/cache/auth/apikey')
      .set('x-api-key', 'sk_apache_abc')
      .send({ domain_id: 'apache-local' });

    expect(res.status).toBe(200);
    expect(res.body.valid).toBe(true);
  });

  test('401 sin x-api-key header', async () => {
    const res = await request(app)
      .post('/api/cache/auth/apikey')
      .send({ domain_id: 'apache-local' });
    expect(res.status).toBe(401);
  });

  test('401 si la key no es válida', async () => {
    const err = new Error('Invalid key'); err.status = 401;
    apikeyService.validateApiKey.mockRejectedValue(err);

    const res = await request(app)
      .post('/api/cache/auth/apikey')
      .set('x-api-key', 'invalid')
      .send({ domain_id: 'apache-local' });

    expect(res.status).toBe(401);
    expect(res.body.valid).toBe(false);
  });
});

describe('POST /api/cache/auth/login', () => {
  test('200 con token si credenciales y dominio son correctos', async () => {
    userService.verifyCredentials.mockResolvedValue({ domain_ids: ['apache-local'] });
    sessionService.signCacheToken.mockReturnValue({ token: 'cache-token', expires_at: 9999999 });

    const res = await request(app)
      .post('/api/cache/auth/login')
      .send({ username: 'admin', password: 'pass123', domain_id: 'apache-local' });

    expect(res.status).toBe(200);
    expect(res.body.token).toBe('cache-token');
  });

  test('403 si el usuario no tiene acceso al dominio', async () => {
    userService.verifyCredentials.mockResolvedValue({ domain_ids: ['otro-dominio'] });

    const res = await request(app)
      .post('/api/cache/auth/login')
      .send({ username: 'admin', password: 'pass123', domain_id: 'apache-local' });

    expect(res.status).toBe(403);
  });

  test('401 si las credenciales son incorrectas', async () => {
    const err = new Error('Invalid credentials'); err.status = 401;
    userService.verifyCredentials.mockRejectedValue(err);

    const res = await request(app)
      .post('/api/cache/auth/login')
      .send({ username: 'admin', password: 'wrong', domain_id: 'apache-local' });

    expect(res.status).toBe(401);
  });
});

describe('POST /api/cache/auth/validate', () => {
  test('200 { valid: true } con token válido', async () => {
    sessionService.verifyCacheToken.mockReturnValue({ sub: 'admin', domain_id: 'apache-local' });

    const res = await request(app)
      .post('/api/cache/auth/validate')
      .set('Authorization', 'Bearer valid-cache-token')
      .send({ domain_id: 'apache-local' });

    expect(res.status).toBe(200);
    expect(res.body.valid).toBe(true);
  });

  test('401 si el token es inválido', async () => {
    const err = new Error('Invalid token'); err.status = 401;
    sessionService.verifyCacheToken.mockImplementation(() => { throw err; });

    const res = await request(app)
      .post('/api/cache/auth/validate')
      .set('Authorization', 'Bearer bad-token')
      .send({ domain_id: 'apache-local' });

    expect(res.status).toBe(401);
    expect(res.body.valid).toBe(false);
  });
});

describe('GET /api/cache/domains/:domain_id/config', () => {
  test('200 con config completa (dominio + URLs)', async () => {
    apikeyService.validateApiKey.mockResolvedValue({ id: 'key-1', domain_ids: ['apache-local'] });
    domainService.getDomain.mockResolvedValue({
      domain_id: 'apache-local', name: 'apache.local',
    });
    urlService.listUrls.mockResolvedValue([
      {
        url_id: 'url-1',
        pattern: 'http://apache-svc/*',
        ttl_secs: 300,
        policy: 'LRU',
        extensions: ['html'],
        max_size_mb: 30,
        auth: ['apikey', 'user-pass'],
      },
    ]);

    const res = await request(app)
      .get('/api/cache/domains/apache-local/config')
      .set('x-api-key', 'sk_apache_abc');

    expect(res.status).toBe(200);
    expect(res.body.name).toBe('apache.local');
    expect(res.body.urls).toHaveLength(1);
    expect(res.body.urls[0].policy).toBe('LRU');
    expect(res.body.urls[0].max_size_mb).toBe(30);
    expect(res.body.urls[0].auth).toEqual(['apikey', 'user-pass']);
  });

  test('401 sin x-api-key', async () => {
    const res = await request(app).get('/api/cache/domains/apache-local/config');
    expect(res.status).toBe(401);
  });

  test('404 si el dominio no existe', async () => {
    apikeyService.validateApiKey.mockResolvedValue({ id: 'key-1', domain_ids: ['apache-local'] });
    domainService.getDomain.mockResolvedValue(null);

    const res = await request(app)
      .get('/api/cache/domains/apache-local/config')
      .set('x-api-key', 'sk_apache_abc');

    expect(res.status).toBe(404);
  });
});

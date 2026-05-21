/**
 * Pruebas de integración ligera para rutas /api/domains.
 * domainService y sessionService se mockean para aislar de Firestore y JWT real.
 */

process.env.JWT_SECRET = 'test-ui-secret-32chars-minimum!!';
process.env.JWT_CACHE_SECRET = 'test-cache-secret-32chars-min!!!';

jest.mock('../../src/services/domainService');
jest.mock('../../src/services/sessionService');
jest.mock('../../src/config/firebase', () => ({ db: {} }));

const request = require('supertest');
const app = require('../../src/app');
const domainService = require('../../src/services/domainService');
const { verifyUIToken } = require('../../src/services/sessionService');

const AUTH = 'Bearer mock-token';

beforeEach(() => {
  jest.clearAllMocks();
  verifyUIToken.mockReturnValue({ sub: 'admin' });
});

describe('GET /api/domains', () => {
  test('200 con lista de dominios', async () => {
    domainService.listDomains.mockResolvedValue([
      { domain_id: 'apache-local', name: 'apache.local', max_size_mb: 30, verified: true },
    ]);

    const res = await request(app).get('/api/domains').set('Authorization', AUTH);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });

  test('401 sin Authorization header', async () => {
    const res = await request(app).get('/api/domains');
    expect(res.status).toBe(401);
  });
});

describe('POST /api/domains', () => {
  test('201 con datos válidos', async () => {
    domainService.createDomain.mockResolvedValue({
      domain_id: 'apache-local',
      name: 'apache.local',
      max_size_mb: 30,
      txt_record: 'proxycache-verify=abc',
      verified: false,
    });

    const res = await request(app)
      .post('/api/domains')
      .set('Authorization', AUTH)
      .send({ name: 'apache.local', max_size_mb: 30 });

    expect(res.status).toBe(201);
    expect(res.body.txt_record).toBeDefined();
  });

  test('400 si falta max_size_mb', async () => {
    const res = await request(app)
      .post('/api/domains')
      .set('Authorization', AUTH)
      .send({ name: 'apache.local' });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/domains/:domain_id/verify', () => {
  test('200 { verified: true } si el TXT record existe', async () => {
    domainService.verifyDomain.mockResolvedValue(true);

    const res = await request(app)
      .post('/api/domains/apache-local/verify')
      .set('Authorization', AUTH);

    expect(res.status).toBe(200);
    expect(res.body.verified).toBe(true);
  });

  test('400 si el TXT record no se encuentra', async () => {
    const err = new Error('TXT record not found in DNS'); err.status = 400;
    domainService.verifyDomain.mockRejectedValue(err);

    const res = await request(app)
      .post('/api/domains/apache-local/verify')
      .set('Authorization', AUTH);

    expect(res.status).toBe(400);
  });

  test('404 si el dominio no existe', async () => {
    const err = new Error('Domain not found'); err.status = 404;
    domainService.verifyDomain.mockRejectedValue(err);

    const res = await request(app)
      .post('/api/domains/no-existe/verify')
      .set('Authorization', AUTH);

    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/domains/:domain_id', () => {
  test('200 { message: "deleted" }', async () => {
    domainService.deleteDomain.mockResolvedValue();

    const res = await request(app)
      .delete('/api/domains/apache-local')
      .set('Authorization', AUTH);

    expect(res.status).toBe(200);
    expect(res.body.message).toBe('deleted');
  });
});

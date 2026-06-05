/**
 * Pruebas de integración ligera para /api/ip2city.
 * ip2cityService y sessionService se mockean para aislar de Firestore y JWT real.
 */

process.env.JWT_SECRET = 'test-ui-secret-32chars-minimum!!';
process.env.JWT_CACHE_SECRET = 'test-cache-secret-32chars-min!!!';

jest.mock('../../src/services/ip2cityService');
jest.mock('../../src/services/sessionService');
jest.mock('../../src/config/firebase', () => ({ db: {} }));

const request = require('supertest');
const app = require('../../src/app');
const ip2cityService = require('../../src/services/ip2cityService');
const { verifyUIToken } = require('../../src/services/sessionService');

const AUTH = 'Bearer mock-token';

beforeEach(() => {
  jest.clearAllMocks();
  verifyUIToken.mockReturnValue({ sub: 'admin' });
});

describe('auth', () => {
  test('401 sin token', async () => {
    const res = await request(app).get('/api/ip2city');
    expect(res.status).toBe(401);
  });
});

describe('GET /api/ip2city', () => {
  test('200 con lista de overrides', async () => {
    ip2cityService.listOverrides.mockResolvedValue([
      { id: '1.2.3.4', IP: '1.2.3.4', Country: 'United States', Code: 'US' },
    ]);
    const res = await request(app).get('/api/ip2city').set('Authorization', AUTH);
    expect(res.status).toBe(200);
    expect(res.body[0].Code).toBe('US');
  });
});

describe('POST /api/ip2city', () => {
  test('201 crea override y normaliza el code a mayúsculas', async () => {
    ip2cityService.setOverride.mockResolvedValue({ IP: '1.2.3.4', Country: 'Costa Rica', Code: 'CR' });
    const res = await request(app)
      .post('/api/ip2city')
      .set('Authorization', AUTH)
      .send({ ip: '1.2.3.4', country: 'Costa Rica', code: 'cr' });
    expect(res.status).toBe(201);
    expect(res.body.Code).toBe('CR');
    expect(ip2cityService.setOverride).toHaveBeenCalledWith({ ip: '1.2.3.4', country: 'Costa Rica', code: 'cr' });
  });

  test('400 si la ip es inválida', async () => {
    const res = await request(app)
      .post('/api/ip2city')
      .set('Authorization', AUTH)
      .send({ ip: 'nope', country: 'X', code: 'US' });
    expect(res.status).toBe(400);
  });

  test('400 si el code no es de 2 letras', async () => {
    const res = await request(app)
      .post('/api/ip2city')
      .set('Authorization', AUTH)
      .send({ ip: '1.2.3.4', country: 'X', code: 'USA' });
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/ip2city/:ip', () => {
  test('200 elimina override existente', async () => {
    ip2cityService.deleteOverride.mockResolvedValue();
    const res = await request(app).delete('/api/ip2city/1.2.3.4').set('Authorization', AUTH);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
  });

  test('404 si no existe', async () => {
    ip2cityService.deleteOverride.mockRejectedValue(Object.assign(new Error('ip2city override not found'), { status: 404 }));
    const res = await request(app).delete('/api/ip2city/9.9.9.9').set('Authorization', AUTH);
    expect(res.status).toBe(404);
  });
});

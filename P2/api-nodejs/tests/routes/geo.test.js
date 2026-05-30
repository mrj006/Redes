/**
 * Pruebas de integración ligera para /api/geo/:ip.
 * geoService se mockea; firebase también para que el require chain no
 * intente cargar credenciales reales.
 */

process.env.JWT_SECRET = 'test-ui-secret-32chars-minimum!!';
process.env.JWT_CACHE_SECRET = 'test-cache-secret-32chars-min!!!';

jest.mock('../../src/services/geoService');
jest.mock('../../src/config/firebase', () => ({
  db: {},
  storageBucket: { file: jest.fn() },
}));

const request = require('supertest');
const app = require('../../src/app');
const geoService = require('../../src/services/geoService');

beforeEach(() => jest.clearAllMocks());

describe('GET /api/geo/:ip', () => {
  test('200 con datos cuando la IP existe', async () => {
    geoService.lookupIp.mockResolvedValue({
      ip: '8.8.8.8',
      country: 'United States',
      code: 'US',
    });

    const res = await request(app).get('/api/geo/8.8.8.8');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ip: '8.8.8.8', country: 'United States', code: 'US' });
  });

  test('200 con IP de Costa Rica', async () => {
    geoService.lookupIp.mockResolvedValue({
      ip: '190.5.4.10',
      country: 'Costa Rica',
      code: 'CR',
    });

    const res = await request(app).get('/api/geo/190.5.4.10');
    expect(res.status).toBe(200);
    expect(res.body.code).toBe('CR');
  });

  test('400 si la IP es inválida', async () => {
    const res = await request(app).get('/api/geo/not-an-ip');
    expect(res.status).toBe(400);
    expect(geoService.lookupIp).not.toHaveBeenCalled();
  });

  test('404 si la IP no se encuentra en ninguna fuente', async () => {
    geoService.lookupIp.mockResolvedValue(null);
    const res = await request(app).get('/api/geo/203.0.113.1');
    expect(res.status).toBe(404);
  });

  test('500 si el servicio lanza error', async () => {
    geoService.lookupIp.mockRejectedValue(new Error('storage down'));
    const res = await request(app).get('/api/geo/8.8.8.8');
    expect(res.status).toBe(500);
  });

  test('soporta IPv6', async () => {
    geoService.lookupIp.mockResolvedValue({
      ip: '2001:4860:4860::8888',
      country: 'United States',
      code: 'US',
    });

    const res = await request(app).get('/api/geo/2001:4860:4860::8888');
    expect(res.status).toBe(200);
  });
});

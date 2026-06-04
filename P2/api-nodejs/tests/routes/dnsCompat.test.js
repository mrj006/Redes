/**
 * Pruebas de integración ligera para los alias del DNS Interceptor:
 * /api/ip2country y /api/exists. Se mockean geoService, geoZoneService,
 * domainService y firebase para no tocar red ni credenciales reales.
 */

process.env.JWT_SECRET = 'test-ui-secret-32chars-minimum!!';
process.env.JWT_CACHE_SECRET = 'test-cache-secret-32chars-min!!!';

jest.mock('../../src/services/geoService');
jest.mock('../../src/services/geoZoneService');
jest.mock('../../src/services/domainService');
jest.mock('../../src/config/firebase', () => ({
  db: {},
  storageBucket: { file: jest.fn() },
}));

const request = require('supertest');
const app = require('../../src/app');
const geoService = require('../../src/services/geoService');
const geoZoneService = require('../../src/services/geoZoneService');
const domainService = require('../../src/services/domainService');

beforeEach(() => jest.clearAllMocks());

describe('GET /api/ip2country', () => {
  test('200 { response: code } cuando la IP se geolocaliza', async () => {
    geoService.lookupIp.mockResolvedValue({ ip: '8.8.8.8', country: 'United States', code: 'US' });

    const res = await request(app).get('/api/ip2country').query({ ip: '8.8.8.8' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ response: 'US' });
  });

  test('400 si falta el query param ip', async () => {
    const res = await request(app).get('/api/ip2country');
    expect(res.status).toBe(400);
  });

  test('400 si la ip es inválida', async () => {
    const res = await request(app).get('/api/ip2country').query({ ip: 'not-an-ip' });
    expect(res.status).toBe(400);
  });

  test('404 si la IP no está en la base de geolocalización', async () => {
    geoService.lookupIp.mockResolvedValue(null);
    const res = await request(app).get('/api/ip2country').query({ ip: '203.0.113.7' });
    expect(res.status).toBe(404);
  });
});

describe('GET /api/exists', () => {
  test('200 con mapa país→IP cuando el dominio existe', async () => {
    domainService.getDomain.mockResolvedValue({ domain_id: 'example-com', name: 'example.com' });
    geoZoneService.listZones.mockResolvedValue([
      { country_code: 'CR', cache_url: 'http://10.0.0.1:8080' },
      { country_code: 'US', cache_url: 'http://10.0.0.2:8080' },
    ]);

    const res = await request(app).get('/api/exists').query({ name: 'example.com' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ CR: '10.0.0.1', US: '10.0.0.2' });
  });

  test('quita el punto final del FQDN antes de slugificar', async () => {
    domainService.getDomain.mockResolvedValue({ domain_id: 'example-com', name: 'example.com' });
    geoZoneService.listZones.mockResolvedValue([{ country_code: 'CR', cache_url: '10.0.0.1' }]);

    const res = await request(app).get('/api/exists').query({ name: 'example.com.' });

    expect(res.status).toBe(200);
    expect(domainService.getDomain).toHaveBeenCalledWith('example-com');
    expect(res.body).toEqual({ CR: '10.0.0.1' });
  });

  test('omite zonas cuyo cache_url es un hostname (no sirve para record A)', async () => {
    domainService.getDomain.mockResolvedValue({ domain_id: 'example-com', name: 'example.com' });
    geoZoneService.listZones.mockResolvedValue([
      { country_code: 'CR', cache_url: 'http://10.0.0.1:8080' },
      { country_code: 'US', cache_url: 'http://cache-us.svc.cluster.local:8080' },
    ]);

    const res = await request(app).get('/api/exists').query({ name: 'example.com' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ CR: '10.0.0.1' });
  });

  test('200 {} cuando el dominio no está registrado', async () => {
    domainService.getDomain.mockResolvedValue(null);
    const res = await request(app).get('/api/exists').query({ name: 'desconocido.local' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({});
  });

  test('400 si falta el query param name', async () => {
    const res = await request(app).get('/api/exists');
    expect(res.status).toBe(400);
  });
});

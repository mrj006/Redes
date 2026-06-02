/**
 * Pruebas de integración ligera para rutas /api/geo/zones.
 * geoZoneService y sessionService se mockean para aislar de Firestore y JWT real.
 */

process.env.JWT_SECRET = 'test-ui-secret-32chars-minimum!!';
process.env.JWT_CACHE_SECRET = 'test-cache-secret-32chars-min!!!';

jest.mock('../../src/services/geoZoneService');
jest.mock('../../src/services/sessionService');
jest.mock('../../src/config/firebase', () => ({ db: {} }));

const request = require('supertest');
const app = require('../../src/app');
const geoZoneService = require('../../src/services/geoZoneService');
const { verifyUIToken } = require('../../src/services/sessionService');

const AUTH = 'Bearer mock-token';

beforeEach(() => {
  jest.clearAllMocks();
  verifyUIToken.mockReturnValue({ sub: 'admin' });
});

describe('GET /api/geo/zones', () => {
  test('200 con lista de zonas', async () => {
    geoZoneService.listZones.mockResolvedValue([
      { id: 'CR', country_code: 'CR', country_name: 'Costa Rica', cache_url: 'http://cr:8080', algorithm: 'LRU' },
    ]);

    const res = await request(app).get('/api/geo/zones').set('Authorization', AUTH);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].id).toBe('CR');
  });

  test('401 sin Authorization header', async () => {
    const res = await request(app).get('/api/geo/zones');
    expect(res.status).toBe(401);
  });
});

describe('POST /api/geo/zones', () => {
  test('201 con payload válido', async () => {
    geoZoneService.createZone.mockResolvedValue({
      id: 'CR', country_code: 'CR', country_name: 'Costa Rica', cache_url: 'http://cr:8080', algorithm: 'LRU',
    });

    const res = await request(app)
      .post('/api/geo/zones')
      .set('Authorization', AUTH)
      .send({
        country_code: 'CR',
        country_name: 'Costa Rica',
        cache_url: 'http://cr:8080',
      });

    expect(res.status).toBe(201);
    expect(res.body.id).toBe('CR');
  });

  test('400 si falta country_code', async () => {
    const res = await request(app)
      .post('/api/geo/zones')
      .set('Authorization', AUTH)
      .send({ country_name: 'Costa Rica', cache_url: 'http://cr:8080' });

    expect(res.status).toBe(400);
    expect(geoZoneService.createZone).not.toHaveBeenCalled();
  });

  test('400 si country_code no tiene 2 letras', async () => {
    const res = await request(app)
      .post('/api/geo/zones')
      .set('Authorization', AUTH)
      .send({ country_code: 'CRC', country_name: 'Costa Rica', cache_url: 'http://cr:8080' });

    expect(res.status).toBe(400);
  });

  test('400 si algorithm no es uno permitido', async () => {
    const res = await request(app)
      .post('/api/geo/zones')
      .set('Authorization', AUTH)
      .send({
        country_code: 'CR',
        country_name: 'Costa Rica',
        cache_url: 'http://cr:8080',
        algorithm: 'INVALID',
      });

    expect(res.status).toBe(400);
  });

  test('409 si la zona ya existe', async () => {
    const err = new Error('Zone already exists for this country');
    err.status = 409;
    geoZoneService.createZone.mockRejectedValue(err);

    const res = await request(app)
      .post('/api/geo/zones')
      .set('Authorization', AUTH)
      .send({ country_code: 'CR', country_name: 'Costa Rica', cache_url: 'http://cr:8080' });

    expect(res.status).toBe(409);
  });
});

describe('PUT /api/geo/zones/:id', () => {
  test('200 actualiza zona existente', async () => {
    geoZoneService.updateZone.mockResolvedValue({
      id: 'CR', country_code: 'CR', country_name: 'Costa Rica', cache_url: 'http://cr-v2:8080', algorithm: 'LRU',
    });

    const res = await request(app)
      .put('/api/geo/zones/CR')
      .set('Authorization', AUTH)
      .send({ cache_url: 'http://cr-v2:8080' });

    expect(res.status).toBe(200);
    expect(res.body.cache_url).toBe('http://cr-v2:8080');
    expect(geoZoneService.updateZone).toHaveBeenCalledWith('CR', { cache_url: 'http://cr-v2:8080' });
  });

  test('normaliza el id a mayúsculas antes de pasarlo al service', async () => {
    geoZoneService.updateZone.mockResolvedValue({ id: 'CR', country_code: 'CR' });

    await request(app)
      .put('/api/geo/zones/cr')
      .set('Authorization', AUTH)
      .send({ cache_url: 'http://x:8080' });

    expect(geoZoneService.updateZone).toHaveBeenCalledWith('CR', expect.any(Object));
  });

  test('404 si la zona no existe', async () => {
    const err = new Error('Zone not found');
    err.status = 404;
    geoZoneService.updateZone.mockRejectedValue(err);

    const res = await request(app)
      .put('/api/geo/zones/XX')
      .set('Authorization', AUTH)
      .send({ cache_url: 'http://x:8080' });

    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/geo/zones/:id', () => {
  test('200 elimina la zona', async () => {
    geoZoneService.deleteZone.mockResolvedValue();

    const res = await request(app).delete('/api/geo/zones/CR').set('Authorization', AUTH);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
    expect(geoZoneService.deleteZone).toHaveBeenCalledWith('CR');
  });

  test('404 si la zona no existe', async () => {
    const err = new Error('Zone not found');
    err.status = 404;
    geoZoneService.deleteZone.mockRejectedValue(err);

    const res = await request(app).delete('/api/geo/zones/XX').set('Authorization', AUTH);

    expect(res.status).toBe(404);
  });
});

describe('coexistencia con GET /api/geo/:ip', () => {
  test('GET /api/geo/zones no es interpretado como :ip (router order respeta literal)', async () => {
    geoZoneService.listZones.mockResolvedValue([]);

    const res = await request(app).get('/api/geo/zones').set('Authorization', AUTH);

    expect(res.status).toBe(200);
    expect(geoZoneService.listZones).toHaveBeenCalled();
  });
});

/**
 * Pruebas unitarias para geoZoneService.
 * Mockea firestore para aislar la lógica de CRUD + normalización + errores.
 */

jest.mock('../../src/config/firebase', () => ({ db: {} }));
jest.mock('../../src/services/firestore');

const fs = require('../../src/services/firestore');
const {
  listZones,
  getZone,
  createZone,
  updateZone,
  deleteZone,
} = require('../../src/services/geoZoneService');

beforeEach(() => jest.clearAllMocks());

describe('listZones', () => {
  test('devuelve array con id en cada zona', async () => {
    fs.listDocs.mockResolvedValue([
      { id: 'CR', country_code: 'CR', country_name: 'Costa Rica', cache_url: 'http://cr:8080', algorithm: 'LRU' },
      { id: 'US', country_code: 'US', country_name: 'United States', cache_url: 'http://us:8080', algorithm: 'LFU' },
    ]);

    const result = await listZones();

    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('CR');
    expect(result[1].country_code).toBe('US');
  });

  test('lista vacía si no hay zonas', async () => {
    fs.listDocs.mockResolvedValue([]);
    const result = await listZones();
    expect(result).toEqual([]);
  });
});

describe('getZone', () => {
  test('devuelve la zona con id si existe', async () => {
    fs.getDoc.mockResolvedValue({
      id: 'CR', country_code: 'CR', country_name: 'Costa Rica', cache_url: 'http://cr:8080', algorithm: 'LRU',
    });

    const result = await getZone('CR');

    expect(result.id).toBe('CR');
    expect(result.country_name).toBe('Costa Rica');
  });

  test('null si la zona no existe', async () => {
    fs.getDoc.mockResolvedValue(null);
    const result = await getZone('XX');
    expect(result).toBeNull();
  });
});

describe('createZone', () => {
  test('crea zona con country_code uppercase y algorithm default LRU', async () => {
    fs.getDoc.mockResolvedValue(null);
    fs.setDoc.mockResolvedValue({});

    const result = await createZone({
      country_code: 'cr',
      country_name: 'Costa Rica',
      cache_url: 'http://cr:8080',
    });

    expect(result.id).toBe('CR');
    expect(result.country_code).toBe('CR');
    expect(result.algorithm).toBe('LRU');
    expect(fs.setDoc).toHaveBeenCalledWith('geo_zones', 'CR', {
      country_code: 'CR',
      country_name: 'Costa Rica',
      cache_url: 'http://cr:8080',
      algorithm: 'LRU',
    });
  });

  test('respeta algorithm explícito', async () => {
    fs.getDoc.mockResolvedValue(null);
    fs.setDoc.mockResolvedValue({});

    const result = await createZone({
      country_code: 'US',
      country_name: 'United States',
      cache_url: 'http://us:8080',
      algorithm: 'LFU',
    });

    expect(result.algorithm).toBe('LFU');
  });

  test('lanza 409 si la zona ya existe', async () => {
    fs.getDoc.mockResolvedValue({ id: 'CR' });

    await expect(
      createZone({
        country_code: 'CR',
        country_name: 'Costa Rica',
        cache_url: 'http://cr:8080',
      })
    ).rejects.toMatchObject({ status: 409 });
  });
});

describe('updateZone', () => {
  test('actualiza solo campos presentes, preserva el resto', async () => {
    fs.getDoc.mockResolvedValue({
      country_code: 'CR', country_name: 'Costa Rica', cache_url: 'http://cr:8080', algorithm: 'LRU',
    });
    fs.updateDoc.mockResolvedValue({});

    const result = await updateZone('CR', { cache_url: 'http://cr-v2:8080' });

    expect(result.cache_url).toBe('http://cr-v2:8080');
    expect(result.algorithm).toBe('LRU');
    expect(fs.updateDoc).toHaveBeenCalledWith('geo_zones', 'CR', {
      cache_url: 'http://cr-v2:8080',
    });
  });

  test('lanza 404 si la zona no existe', async () => {
    fs.getDoc.mockResolvedValue(null);

    await expect(updateZone('XX', { cache_url: 'http://x:8080' })).rejects.toMatchObject({
      status: 404,
    });
    expect(fs.updateDoc).not.toHaveBeenCalled();
  });

  test('no llama updateDoc si no hay campos para actualizar', async () => {
    fs.getDoc.mockResolvedValue({
      country_code: 'CR', country_name: 'Costa Rica', cache_url: 'http://cr:8080', algorithm: 'LRU',
    });

    await updateZone('CR', {});

    expect(fs.updateDoc).not.toHaveBeenCalled();
  });
});

describe('deleteZone', () => {
  test('elimina la zona si existe', async () => {
    fs.getDoc.mockResolvedValue({ id: 'CR' });
    fs.deleteDoc.mockResolvedValue({});

    await deleteZone('CR');

    expect(fs.deleteDoc).toHaveBeenCalledWith('geo_zones', 'CR');
  });

  test('lanza 404 si la zona no existe', async () => {
    fs.getDoc.mockResolvedValue(null);

    await expect(deleteZone('XX')).rejects.toMatchObject({ status: 404 });
    expect(fs.deleteDoc).not.toHaveBeenCalled();
  });
});

/**
 * Pruebas unitarias de geoService. Mockea firestore + storage + maxmind
 * para aislar la lógica de lookup + write-on-miss del módulo.
 */

process.env.IP2CITY_BUCKET_FILENAME = 'test.mmdb';
process.env.IP2CITY_LOCAL_FILENAME = '/tmp/test-mmdb.test';
process.env.IP2LOCATION_FIRESTORE_COLLECTION = 'ip2city';

jest.mock('fs', () => {
  const actual = jest.requireActual('fs');
  return { ...actual, existsSync: jest.fn().mockReturnValue(true) };
});
jest.mock('../../src/services/firestore');
jest.mock('../../src/config/firebase', () => ({
  storageBucket: { file: jest.fn(() => ({ download: jest.fn().mockResolvedValue() })) },
}));

// Prefix `mock` requerido por jest para que el factory de jest.mock
// pueda referenciar la variable hoisted (precaución contra
// inicialización). El reader queda compartido entre tests; cada uno
// reconfigura su .get() en beforeEach.
const mockMmdbReader = { get: jest.fn() };
jest.mock('maxmind', () => ({
  open: jest.fn().mockResolvedValue(mockMmdbReader),
}));

const fsDb = require('../../src/services/firestore');
const { lookupIp } = require('../../src/services/geoService');

beforeEach(() => {
  jest.clearAllMocks();
  mockMmdbReader.get.mockReset();
});

describe('lookupIp', () => {
  test('devuelve doc de Firestore si existe (cache HIT, sin tocar MMDB)', async () => {
    fsDb.getDoc.mockResolvedValue({ IP: '8.8.8.8', Country: 'United States', Code: 'US' });

    const result = await lookupIp('8.8.8.8');

    expect(result).toEqual({ ip: '8.8.8.8', country: 'United States', code: 'US' });
    expect(fsDb.setDoc).not.toHaveBeenCalled();
    expect(mockMmdbReader.get).not.toHaveBeenCalled();
  });

  test('cae al MMDB si Firestore no tiene la IP, escribe fire-and-forget', async () => {
    fsDb.getDoc.mockResolvedValue(null);
    fsDb.setDoc.mockResolvedValue({});
    mockMmdbReader.get.mockReturnValue({
      country: { iso_code: 'CR', names: { en: 'Costa Rica' } },
    });

    const result = await lookupIp('190.5.4.10');

    expect(result).toEqual({ ip: '190.5.4.10', country: 'Costa Rica', code: 'CR' });
    expect(mockMmdbReader.get).toHaveBeenCalledWith('190.5.4.10');
    await new Promise((r) => setImmediate(r));
    expect(fsDb.setDoc).toHaveBeenCalledWith('ip2city', '190.5.4.10', {
      IP: '190.5.4.10',
      Country: 'Costa Rica',
      Code: 'CR',
    });
  });

  test('devuelve null si MMDB tampoco tiene la IP', async () => {
    fsDb.getDoc.mockResolvedValue(null);
    mockMmdbReader.get.mockReturnValue(null);

    const result = await lookupIp('203.0.113.1');

    expect(result).toBeNull();
    expect(fsDb.setDoc).not.toHaveBeenCalled();
  });

  test('no escribe cuando el resultado del MMDB no tiene iso_code', async () => {
    fsDb.getDoc.mockResolvedValue(null);
    mockMmdbReader.get.mockReturnValue({ country: { names: { en: 'Antarctica' } } });

    const result = await lookupIp('203.0.113.1');

    expect(result).toBeNull();
    expect(fsDb.setDoc).not.toHaveBeenCalled();
  });
});

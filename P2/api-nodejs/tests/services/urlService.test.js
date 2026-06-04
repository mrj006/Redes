/**
 * Pruebas unitarias para urlService.
 */

jest.mock('../../src/config/firebase', () => ({ db: {} }));
jest.mock('../../src/services/firestore');

const fs = require('../../src/services/firestore');
const { createUrl, listUrls, getUrl, updateUrl, deleteUrl } = require('../../src/services/urlService');

beforeEach(() => jest.clearAllMocks());

describe('createUrl', () => {
  test('crea URL con policy válida, persiste max_size_mb y auth, genera url_id', async () => {
    fs.setSubDoc.mockResolvedValue({});

    const result = await createUrl('apache-local', {
      pattern: 'http://apache-svc/*',
      ttl_secs: 300,
      policy: 'LRU',
      extensions: ['html', 'css'],
      max_size_mb: 30,
      auth: ['apikey', 'user-pass'],
    });

    expect(result.url_id).toBeDefined();
    expect(result.pattern).toBe('http://apache-svc/*');
    expect(result.policy).toBe('LRU');
    expect(result.max_size_mb).toBe(30);
    expect(result.auth).toEqual(['apikey', 'user-pass']);
    expect(fs.setSubDoc).toHaveBeenCalledWith(
      'domains', 'apache-local', 'urls', result.url_id,
      {
        pattern: 'http://apache-svc/*',
        ttl_secs: 300,
        policy: 'LRU',
        extensions: ['html', 'css'],
        max_size_mb: 30,
        auth: ['apikey', 'user-pass'],
      }
    );
  });

  test('lanza error 400 si policy es inválida', async () => {
    await expect(
      createUrl('apache-local', {
        pattern: 'http://svc/*',
        ttl_secs: 300,
        policy: 'INVALID',
        extensions: ['html'],
        max_size_mb: 10,
        auth: ['apikey'],
      })
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe('listUrls', () => {
  test('devuelve array con url_id mapeado desde id', async () => {
    fs.listSubDocs.mockResolvedValue([
      {
        id: 'uuid-1',
        pattern: 'http://apache-svc/*',
        ttl_secs: 300,
        policy: 'LRU',
        extensions: ['html'],
        max_size_mb: 30,
        auth: ['apikey', 'user-pass'],
      },
    ]);

    const result = await listUrls('apache-local');
    expect(result[0].url_id).toBe('uuid-1');
    expect(result[0].max_size_mb).toBe(30);
    expect(result[0].auth).toEqual(['apikey', 'user-pass']);
  });
});

describe('getUrl', () => {
  test('devuelve la URL si existe', async () => {
    fs.getSubDoc.mockResolvedValue({ id: 'uuid-1', pattern: '*', ttl_secs: 60, policy: 'FIFO', extensions: ['js'] });
    const result = await getUrl('apache-local', 'uuid-1');
    expect(result.url_id).toBe('uuid-1');
  });

  test('devuelve null si no existe', async () => {
    fs.getSubDoc.mockResolvedValue(null);
    const result = await getUrl('apache-local', 'no-existe');
    expect(result).toBeNull();
  });
});

describe('updateUrl', () => {
  test('actualiza campos parciales', async () => {
    fs.updateSubDoc.mockResolvedValue({});
    const result = await updateUrl('apache-local', 'uuid-1', { ttl_secs: 600 });
    expect(fs.updateSubDoc).toHaveBeenCalledWith('domains', 'apache-local', 'urls', 'uuid-1', { ttl_secs: 600 });
    expect(result.ttl_secs).toBe(600);
  });

  test('lanza error 400 si la nueva policy es inválida', async () => {
    await expect(updateUrl('apache-local', 'uuid-1', { policy: 'BAD' })).rejects.toMatchObject({ status: 400 });
  });
});

describe('deleteUrl', () => {
  test('llama deleteSubDoc con los parámetros correctos', async () => {
    fs.deleteSubDoc.mockResolvedValue();
    await deleteUrl('apache-local', 'uuid-1');
    expect(fs.deleteSubDoc).toHaveBeenCalledWith('domains', 'apache-local', 'urls', 'uuid-1');
  });
});

/**
 * Pruebas unitarias para apikeyService.
 */

jest.mock('../../src/config/firebase', () => ({ db: {} }));
jest.mock('../../src/services/firestore');

const fs = require('../../src/services/firestore');
const { createApiKey, listApiKeys, deleteApiKey, validateApiKey } = require('../../src/services/apikeyService');

beforeEach(() => jest.clearAllMocks());

describe('createApiKey', () => {
  test('genera value con formato sk_<domain>_<hex> y retorna key completa', async () => {
    fs.setDoc.mockResolvedValue({});

    const result = await createApiKey(['apache-local']);

    expect(result.key_id).toBeDefined();
    expect(result.value).toMatch(/^sk_apache-loc_/);
    expect(result.active).toBe(true);
    expect(result.domain_ids).toEqual(['apache-local']);
    expect(fs.setDoc).toHaveBeenCalledWith('api_keys', result.key_id, expect.objectContaining({
      active: true,
      domain_ids: ['apache-local'],
    }));
  });
});

describe('listApiKeys', () => {
  test('trunca el value a preview de 8 caracteres + "..."', async () => {
    fs.listDocs.mockResolvedValue([
      { id: 'key-1', value: 'sk_apache-local_abcdef1234567890', active: true, domain_ids: ['apache-local'] },
    ]);

    const result = await listApiKeys();
    expect(result[0].value_preview).toBe('sk_apach...');
    expect(result[0].value_preview).not.toContain('abcdef');
  });
});

describe('deleteApiKey', () => {
  test('hace soft delete marcando active=false', async () => {
    fs.updateDoc.mockResolvedValue({});
    await deleteApiKey('key-1');
    expect(fs.updateDoc).toHaveBeenCalledWith('api_keys', 'key-1', { active: false });
  });
});

describe('validateApiKey', () => {
  const key = { id: 'key-1', value: 'sk_apache_abc', active: true, domain_ids: ['apache-local'] };

  test('devuelve la key si es válida y cubre el dominio', async () => {
    fs.queryDocs.mockResolvedValue([key]);
    const result = await validateApiKey('sk_apache_abc', 'apache-local');
    expect(result).toEqual(key);
  });

  test('lanza 401 si la key no existe', async () => {
    fs.queryDocs.mockResolvedValue([]);
    await expect(validateApiKey('noexiste', 'apache-local')).rejects.toMatchObject({ status: 401 });
  });

  test('lanza 401 si la key está inactiva', async () => {
    fs.queryDocs.mockResolvedValue([{ ...key, active: false }]);
    await expect(validateApiKey('sk_apache_abc', 'apache-local')).rejects.toMatchObject({ status: 401 });
  });

  test('lanza 403 si la key no cubre el dominio', async () => {
    fs.queryDocs.mockResolvedValue([key]);
    await expect(validateApiKey('sk_apache_abc', 'otro-dominio')).rejects.toMatchObject({ status: 403 });
  });
});

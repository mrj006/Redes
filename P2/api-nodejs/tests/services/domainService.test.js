/**
 * Pruebas unitarias para domainService.
 * Firestore y dns se mockean completamente — no hay red real.
 */

jest.mock('../../src/services/firestore');
jest.mock('dns', () => ({ promises: { resolveTxt: jest.fn() } }));

const dns = require('dns');
const fs = require('../../src/services/firestore');
const {
  createDomain,
  listDomains,
  getDomain,
  updateDomain,
  deleteDomain,
  verifyDomain,
} = require('../../src/services/domainService');

beforeEach(() => jest.clearAllMocks());

describe('createDomain', () => {
  test('genera domain_id como slug del nombre y txt_record con prefijo correcto', async () => {
    fs.setDoc.mockResolvedValue({});

    const result = await createDomain('apache.local', 30);

    expect(result.domain_id).toBe('apache-local');
    expect(result.txt_record).toMatch(/^proxycache-verify=/);
    expect(result.verified).toBe(false);
    expect(result.name).toBe('apache.local');
    expect(result.max_size_mb).toBe(30);
    expect(fs.setDoc).toHaveBeenCalledWith('domains', 'apache-local', expect.objectContaining({
      name: 'apache.local',
      max_size_mb: 30,
      verified: false,
    }));
  });
});

describe('listDomains', () => {
  test('mapea los documentos añadiendo domain_id desde id', async () => {
    fs.listDocs.mockResolvedValue([
      { id: 'apache-local', name: 'apache.local', max_size_mb: 30, verified: true, txt_record: 'proxycache-verify=abc' },
    ]);

    const result = await listDomains();
    expect(result).toHaveLength(1);
    expect(result[0].domain_id).toBe('apache-local');
  });
});

describe('getDomain', () => {
  test('devuelve el dominio si existe', async () => {
    fs.getDoc.mockResolvedValue({ id: 'apache-local', name: 'apache.local', max_size_mb: 30, verified: false, txt_record: 'abc' });
    const result = await getDomain('apache-local');
    expect(result.domain_id).toBe('apache-local');
  });

  test('devuelve null si el dominio no existe', async () => {
    fs.getDoc.mockResolvedValue(null);
    const result = await getDomain('no-existe');
    expect(result).toBeNull();
  });
});

describe('updateDomain', () => {
  test('actualiza solo max_size_mb', async () => {
    fs.updateDoc.mockResolvedValue({});
    const result = await updateDomain('apache-local', 50);
    expect(fs.updateDoc).toHaveBeenCalledWith('domains', 'apache-local', { max_size_mb: 50 });
    expect(result).toEqual({ domain_id: 'apache-local', max_size_mb: 50 });
  });
});

describe('deleteDomain', () => {
  test('elimina primero las URLs y luego el dominio', async () => {
    fs.deleteAllSubDocs.mockResolvedValue();
    fs.deleteDoc.mockResolvedValue();

    await deleteDomain('apache-local');

    expect(fs.deleteAllSubDocs).toHaveBeenCalledWith('domains', 'apache-local', 'urls');
    expect(fs.deleteDoc).toHaveBeenCalledWith('domains', 'apache-local');
    expect(fs.deleteAllSubDocs.mock.invocationCallOrder[0])
      .toBeLessThan(fs.deleteDoc.mock.invocationCallOrder[0]);
  });
});

describe('verifyDomain', () => {
  const domain = {
    id: 'apache-local',
    name: 'apache.local',
    txt_record: 'proxycache-verify=abc123',
    verified: false,
  };

  test('verifica el dominio si el TXT record coincide', async () => {
    fs.getDoc.mockResolvedValue(domain);
    dns.promises.resolveTxt.mockResolvedValue([['proxycache-verify=abc123']]);
    fs.updateDoc.mockResolvedValue({});

    const result = await verifyDomain('apache-local');

    expect(result).toBe(true);
    expect(fs.updateDoc).toHaveBeenCalledWith('domains', 'apache-local', { verified: true });
  });

  test('lanza error 400 si el TXT record no está en el DNS', async () => {
    fs.getDoc.mockResolvedValue(domain);
    dns.promises.resolveTxt.mockResolvedValue([['otro-record=xyz']]);

    await expect(verifyDomain('apache-local')).rejects.toMatchObject({ status: 400 });
  });

  test('lanza error 400 si el DNS falla', async () => {
    fs.getDoc.mockResolvedValue(domain);
    dns.promises.resolveTxt.mockRejectedValue(new Error('ENOTFOUND'));

    await expect(verifyDomain('apache-local')).rejects.toMatchObject({ status: 400 });
  });

  test('lanza error 404 si el dominio no existe en Firestore', async () => {
    fs.getDoc.mockResolvedValue(null);

    await expect(verifyDomain('no-existe')).rejects.toMatchObject({ status: 404 });
  });
});

/**
 * Pruebas unitarias para userService.
 * bcrypt se mockea para que las pruebas no sean lentas por el factor de costo.
 */

jest.mock('../../src/config/firebase', () => ({ db: {} }));
jest.mock('../../src/services/firestore');
jest.mock('bcrypt');

const bcrypt = require('bcrypt');
const fs = require('../../src/services/firestore');
const { createUser, listUsers, updateUser, deleteUser, verifyCredentials } = require('../../src/services/userService');

beforeEach(() => jest.clearAllMocks());

describe('createUser', () => {
  test('hashea el password y escribe en Firestore', async () => {
    bcrypt.hash.mockResolvedValue('$hashed$');
    fs.setDoc.mockResolvedValue({});

    const result = await createUser('admin', 'password123', ['apache-local']);

    expect(bcrypt.hash).toHaveBeenCalledWith('password123', 12);
    expect(fs.setDoc).toHaveBeenCalledWith('users', 'admin', expect.objectContaining({
      password_hash: '$hashed$',
      active: true,
      domain_ids: ['apache-local'],
    }));
    expect(result).toEqual({ username: 'admin', active: true, domain_ids: ['apache-local'] });
    expect(result.password_hash).toBeUndefined();
  });
});

describe('listUsers', () => {
  test('omite password_hash en la respuesta', async () => {
    fs.listDocs.mockResolvedValue([
      { id: 'admin', username: 'admin', password_hash: '$hash$', active: true, domain_ids: [] },
    ]);

    const result = await listUsers();
    expect(result[0].password_hash).toBeUndefined();
    expect(result[0].username).toBe('admin');
  });
});

describe('updateUser', () => {
  test('rehashea el password si se incluye en updates', async () => {
    bcrypt.hash.mockResolvedValue('$newhash$');
    fs.updateDoc.mockResolvedValue({});

    const result = await updateUser('admin', { password: 'newpass123', active: false });

    expect(bcrypt.hash).toHaveBeenCalledWith('newpass123', 12);
    expect(fs.updateDoc).toHaveBeenCalledWith('users', 'admin', expect.objectContaining({
      password_hash: '$newhash$',
      active: false,
    }));
    expect(result.password_hash).toBeUndefined();
    expect(result.password).toBeUndefined();
  });

  test('actualiza domain_ids sin tocar password si no se incluye', async () => {
    fs.updateDoc.mockResolvedValue({});
    await updateUser('admin', { domain_ids: ['otro-dominio'] });
    expect(bcrypt.hash).not.toHaveBeenCalled();
  });
});

describe('deleteUser', () => {
  test('llama deleteDoc con el username correcto', async () => {
    fs.deleteDoc.mockResolvedValue();
    await deleteUser('admin');
    expect(fs.deleteDoc).toHaveBeenCalledWith('users', 'admin');
  });
});

describe('verifyCredentials', () => {
  const userDoc = { id: 'admin', username: 'admin', password_hash: '$hash$', active: true, domain_ids: [] };

  test('devuelve el documento si las credenciales son correctas', async () => {
    fs.getDoc.mockResolvedValue(userDoc);
    bcrypt.compare.mockResolvedValue(true);

    const result = await verifyCredentials('admin', 'correctpass');
    expect(result).toEqual(userDoc);
  });

  test('lanza 401 si el usuario no existe', async () => {
    fs.getDoc.mockResolvedValue(null);
    await expect(verifyCredentials('noexiste', 'pass')).rejects.toMatchObject({ status: 401 });
  });

  test('lanza 401 si el usuario está inactivo', async () => {
    fs.getDoc.mockResolvedValue({ ...userDoc, active: false });
    await expect(verifyCredentials('admin', 'pass')).rejects.toMatchObject({ status: 401 });
  });

  test('lanza 401 si el password es incorrecto', async () => {
    fs.getDoc.mockResolvedValue(userDoc);
    bcrypt.compare.mockResolvedValue(false);
    await expect(verifyCredentials('admin', 'wrongpass')).rejects.toMatchObject({ status: 401 });
  });
});

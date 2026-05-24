/**
 * Lógica de negocio para usuarios del sistema.
 * Gestiona CRUD en la colección /users de Firestore.
 * Los passwords se almacenan siempre como hash bcrypt — nunca en texto plano.
 */

const bcrypt = require('bcrypt');
const fs = require('../services/firestore');

const COLLECTION = 'users';
const SALT_ROUNDS = 12;

/**
 * Entrada:  username {string}, password {string}, domain_ids {string[]}
 * Proceso:  Hashea el password con bcrypt (12 rounds), escribe el documento en Firestore
 *           con active=true.
 * Salida:   {object} { username, active, domain_ids } — sin password_hash
 */
async function createUser(username, password, domain_ids) {
  const password_hash = await bcrypt.hash(password, SALT_ROUNDS);
  const data = { username, password_hash, active: true, domain_ids: domain_ids || [] };
  await fs.setDoc(COLLECTION, username, data);
  return { username, active: true, domain_ids: data.domain_ids };
}

/**
 * Entrada:  Ninguna
 * Proceso:  Lista todos los usuarios; omite el campo password_hash en la respuesta
 * Salida:   {Array<object>} [{ username, active, domain_ids }]
 */
async function listUsers() {
  const docs = await fs.listDocs(COLLECTION);
  return docs.map(({ id, password_hash, ...rest }) => ({ username: id, ...rest }));
}

/**
 * Entrada:  username {string}, updates {object} — { password?, active?, domain_ids? }
 * Proceso:  Si viene password, lo hashea antes de escribir.
 *           Actualiza solo los campos presentes en Firestore.
 * Salida:   {object} { username, ...campos actualizados } — sin password_hash
 */
async function updateUser(username, updates) {
  const data = { ...updates };
  if (data.password) {
    data.password_hash = await bcrypt.hash(data.password, SALT_ROUNDS);
    delete data.password;
  }
  await fs.updateDoc(COLLECTION, username, data);
  const { password_hash, ...safe } = data;
  return { username, ...safe };
}

/**
 * Entrada:  username {string}
 * Proceso:  Elimina el documento del usuario en Firestore
 * Salida:   {void}
 */
async function deleteUser(username) {
  await fs.deleteDoc(COLLECTION, username);
}

/**
 * Entrada:  username {string}, password {string}
 * Proceso:  Obtiene el documento del usuario de Firestore, verifica que exista y esté activo,
 *           compara el password con el hash almacenado usando bcrypt.compare().
 * Salida:   {object} documento del usuario si las credenciales son válidas
 *           Lanza Error 401 si el usuario no existe, está inactivo, o el password es incorrecto
 */
async function verifyCredentials(username, password) {
  const doc = await fs.getDoc(COLLECTION, username);
  if (!doc || !doc.active) {
    const err = new Error('Invalid credentials');
    err.status = 401;
    throw err;
  }
  const valid = await bcrypt.compare(password, doc.password_hash);
  if (!valid) {
    const err = new Error('Invalid credentials');
    err.status = 401;
    throw err;
  }
  return doc;
}

module.exports = { createUser, listUsers, updateUser, deleteUser, verifyCredentials };

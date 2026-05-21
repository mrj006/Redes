/**
 * Wrapper de operaciones CRUD sobre Firestore.
 * Centraliza el acceso a la base de datos para que los servicios de negocio
 * no dependan directamente del SDK de Firebase y puedan mockearse en pruebas.
 */

const { db } = require('../config/firebase');

/**
 * Entrada:  collection {string} — nombre de la colección Firestore
 *           id {string} — ID del documento
 * Proceso:  Lee el documento con get() y convierte el snapshot a objeto plano
 * Salida:   {object|null} datos del documento, o null si no existe
 */
async function getDoc(collection, id) {
  const snap = await db.collection(collection).doc(id).get();
  if (!snap.exists) return null;
  return { id: snap.id, ...snap.data() };
}

/**
 * Entrada:  collection {string} — nombre de la colección Firestore
 * Proceso:  Recupera todos los documentos de la colección
 * Salida:   {Array<object>} array de documentos con su id incluido
 */
async function listDocs(collection) {
  const snap = await db.collection(collection).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * Entrada:  collection {string}, id {string}, data {object}
 * Proceso:  Crea o sobreescribe el documento con set()
 * Salida:   {object} data con el id añadido (refleja lo escrito)
 */
async function setDoc(collection, id, data) {
  await db.collection(collection).doc(id).set(data);
  return { id, ...data };
}

/**
 * Entrada:  collection {string}, id {string}, data {object}
 * Proceso:  Actualiza solo los campos presentes en data con update()
 * Salida:   {object} data con el id añadido
 */
async function updateDoc(collection, id, data) {
  await db.collection(collection).doc(id).update(data);
  return { id, ...data };
}

/**
 * Entrada:  collection {string}, id {string}
 * Proceso:  Elimina el documento con delete()
 * Salida:   {void}
 */
async function deleteDoc(collection, id) {
  await db.collection(collection).doc(id).delete();
}

/**
 * Entrada:  collection {string}, field {string}, op {string}, value {*}
 * Proceso:  Ejecuta una query where(field, op, value) y devuelve todos los resultados
 * Salida:   {Array<object>} documentos que coinciden con el filtro
 */
async function queryDocs(collection, field, op, value) {
  const snap = await db.collection(collection).where(field, op, value).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * Entrada:  parentCollection {string}, parentId {string}, subCollection {string}
 * Proceso:  Lista todos los documentos de una subcolección anidada
 * Salida:   {Array<object>} documentos de la subcolección
 */
async function listSubDocs(parentCollection, parentId, subCollection) {
  const snap = await db
    .collection(parentCollection)
    .doc(parentId)
    .collection(subCollection)
    .get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * Entrada:  parentCollection, parentId, subCollection {string}, id {string}
 * Proceso:  Lee un documento de una subcolección
 * Salida:   {object|null}
 */
async function getSubDoc(parentCollection, parentId, subCollection, id) {
  const snap = await db
    .collection(parentCollection)
    .doc(parentId)
    .collection(subCollection)
    .doc(id)
    .get();
  if (!snap.exists) return null;
  return { id: snap.id, ...snap.data() };
}

/**
 * Entrada:  parentCollection, parentId, subCollection {string}, id {string}, data {object}
 * Proceso:  Crea o sobreescribe un documento en una subcolección
 * Salida:   {object} data con el id añadido
 */
async function setSubDoc(parentCollection, parentId, subCollection, id, data) {
  await db
    .collection(parentCollection)
    .doc(parentId)
    .collection(subCollection)
    .doc(id)
    .set(data);
  return { id, ...data };
}

/**
 * Entrada:  parentCollection, parentId, subCollection {string}, id {string}, data {object}
 * Proceso:  Actualiza campos de un documento en una subcolección
 * Salida:   {object} data con el id añadido
 */
async function updateSubDoc(parentCollection, parentId, subCollection, id, data) {
  await db
    .collection(parentCollection)
    .doc(parentId)
    .collection(subCollection)
    .doc(id)
    .update(data);
  return { id, ...data };
}

/**
 * Entrada:  parentCollection, parentId, subCollection {string}, id {string}
 * Proceso:  Elimina un documento de una subcolección
 * Salida:   {void}
 */
async function deleteSubDoc(parentCollection, parentId, subCollection, id) {
  await db
    .collection(parentCollection)
    .doc(parentId)
    .collection(subCollection)
    .doc(id)
    .delete();
}

/**
 * Entrada:  parentCollection {string}, parentId {string}, subCollection {string}
 * Proceso:  Elimina todos los documentos de una subcolección en un batch
 * Salida:   {void}
 */
async function deleteAllSubDocs(parentCollection, parentId, subCollection) {
  const snap = await db
    .collection(parentCollection)
    .doc(parentId)
    .collection(subCollection)
    .get();
  const batch = db.batch();
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}

module.exports = {
  getDoc,
  listDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  queryDocs,
  listSubDocs,
  getSubDoc,
  setSubDoc,
  updateSubDoc,
  deleteSubDoc,
  deleteAllSubDocs,
};

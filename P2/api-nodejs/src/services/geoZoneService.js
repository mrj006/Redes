/**
 * Lógica de negocio para las geo zones.
 * Una geo zone mapea un país (ISO 3166-1 alpha-2) a un Zonal Cache.
 * El DNS Interceptor consulta esta colección para enrutar peticiones
 * según el origen geográfico de la IP del cliente.
 */

const fs = require('../services/firestore');

const COLLECTION = 'geo_zones';

/**
 * Entrada:  Ninguna
 * Proceso:  Lista todas las geo zones, devuelve cada una con id (=código de país en mayúsculas)
 * Salida:   {Array<object>} [{ id, country_code, country_name, cache_url, algorithm }]
 */
async function listZones() {
  const docs = await fs.listDocs(COLLECTION);
  return docs.map((d) => ({ id: d.id, ...d }));
}

/**
 * Entrada:  id {string} — código de país en mayúsculas (ej. "CR")
 * Proceso:  Lee el documento de la zona desde Firestore
 * Salida:   {object|null} datos de la zona o null si no existe
 */
async function getZone(id) {
  const doc = await fs.getDoc(COLLECTION, id);
  if (!doc) return null;
  return { id: doc.id, ...doc };
}

/**
 * Entrada:  data {object} — { country_code, country_name, cache_url, algorithm? }
 * Proceso:  Normaliza el country_code a mayúsculas, lo usa como id del documento.
 *           Si la zona ya existe, lanza error 409 (un país no puede tener dos cachés).
 *           algorithm default = "LRU" si no viene en el payload.
 * Salida:   {object} documento creado con id
 */
async function createZone({ country_code, country_name, cache_url, algorithm }) {
  const id = country_code.toUpperCase();

  const existing = await fs.getDoc(COLLECTION, id);
  if (existing) {
    const err = new Error('Zone already exists for this country');
    err.status = 409;
    throw err;
  }

  const data = {
    country_code: id,
    country_name,
    cache_url,
    algorithm: algorithm || 'LRU',
  };
  await fs.setDoc(COLLECTION, id, data);
  return { id, ...data };
}

/**
 * Entrada:  id {string}, data {object} — campos parciales: { country_name?, cache_url?, algorithm? }
 * Proceso:  El country_code/id es inmutable. Actualiza solo los campos presentes.
 *           Si la zona no existe, lanza error 404.
 * Salida:   {object} documento actualizado con id
 */
async function updateZone(id, data) {
  const existing = await fs.getDoc(COLLECTION, id);
  if (!existing) {
    const err = new Error('Zone not found');
    err.status = 404;
    throw err;
  }

  const patch = {};
  if (data.country_name !== undefined) patch.country_name = data.country_name;
  if (data.cache_url !== undefined) patch.cache_url = data.cache_url;
  if (data.algorithm !== undefined) patch.algorithm = data.algorithm;

  if (Object.keys(patch).length > 0) {
    await fs.updateDoc(COLLECTION, id, patch);
  }
  return { id, ...existing, ...patch };
}

/**
 * Entrada:  id {string}
 * Proceso:  Elimina la zona. Si no existe, lanza error 404.
 * Salida:   {void}
 */
async function deleteZone(id) {
  const existing = await fs.getDoc(COLLECTION, id);
  if (!existing) {
    const err = new Error('Zone not found');
    err.status = 404;
    throw err;
  }
  await fs.deleteDoc(COLLECTION, id);
}

module.exports = { listZones, getZone, createZone, updateZone, deleteZone };

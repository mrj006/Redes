/**
 * Lógica de negocio para URLs dentro de un dominio.
 * Opera sobre la subcolección /domains/{domain_id}/urls de Firestore.
 */

const { v4: uuidv4 } = require('uuid');
const fs = require('../services/firestore');

const PARENT = 'domains';
const SUB = 'urls';
const VALID_POLICIES = ['LRU', 'LFU', 'FIFO', 'MRU', 'Random'];

/**
 * Entrada:  domain_id {string}
 *           data {object} — { pattern, ttl_secs, policy, extensions, max_size_mb, auth }
 *             pattern     {string}   — URL completa del origen con wildcard (ej. "http://apache-svc/*")
 *             ttl_secs    {number}   — tiempo de vida en segundos
 *             policy      {string}   — algoritmo de reemplazo: LRU|LFU|FIFO|MRU|Random
 *             extensions  {string[]} — extensiones a cachear (ej. ["html","css","js"])
 *             max_size_mb {number}   — cuota de disco para ESTA url
 *             auth        {string[]} — métodos permitidos: subconjunto de ["apikey","user-pass"]
 * Proceso:  Valida que la policy sea válida, genera un url_id con uuid,
 *           escribe el documento en la subcolección de Firestore.
 * Salida:   {object} documento creado con url_id + todos los campos
 */
async function createUrl(domain_id, { pattern, ttl_secs, policy, extensions, max_size_mb, auth }) {
  if (!VALID_POLICIES.includes(policy)) {
    const err = new Error(`policy must be one of: ${VALID_POLICIES.join(', ')}`);
    err.status = 400;
    throw err;
  }

  const url_id = uuidv4();
  const data = { pattern, ttl_secs, policy, extensions, max_size_mb, auth };
  await fs.setSubDoc(PARENT, domain_id, SUB, url_id, data);

  return { url_id, ...data };
}

/**
 * Entrada:  domain_id {string}
 * Proceso:  Lista todos los documentos de la subcolección /urls del dominio
 * Salida:   {Array<object>} lista de URLs con su url_id
 */
async function listUrls(domain_id) {
  const docs = await fs.listSubDocs(PARENT, domain_id, SUB);
  return docs.map((d) => ({ url_id: d.id, ...d }));
}

/**
 * Entrada:  domain_id {string}, url_id {string}
 * Proceso:  Lee el documento de la URL desde Firestore
 * Salida:   {object|null} datos de la URL o null si no existe
 */
async function getUrl(domain_id, url_id) {
  const doc = await fs.getSubDoc(PARENT, domain_id, SUB, url_id);
  if (!doc) return null;
  return { url_id: doc.id, ...doc };
}

/**
 * Entrada:  domain_id {string}, url_id {string}
 *           data {object} — campos parciales a actualizar: { pattern?, ttl_secs?, policy?, extensions? }
 * Proceso:  Si se incluye policy, valida que sea uno de los valores permitidos.
 *           Actualiza solo los campos presentes en Firestore.
 * Salida:   {object} { url_id, ...campos actualizados }
 */
async function updateUrl(domain_id, url_id, data) {
  if (data.policy && !VALID_POLICIES.includes(data.policy)) {
    const err = new Error(`policy must be one of: ${VALID_POLICIES.join(', ')}`);
    err.status = 400;
    throw err;
  }
  await fs.updateSubDoc(PARENT, domain_id, SUB, url_id, data);
  return { url_id, ...data };
}

/**
 * Entrada:  domain_id {string}, url_id {string}
 * Proceso:  Elimina el documento de la URL en Firestore
 * Salida:   {void}
 */
async function deleteUrl(domain_id, url_id) {
  await fs.deleteSubDoc(PARENT, domain_id, SUB, url_id);
}

module.exports = { createUrl, listUrls, getUrl, updateUrl, deleteUrl, VALID_POLICIES };

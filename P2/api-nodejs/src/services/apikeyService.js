/**
 * Lógica de negocio para API keys.
 * Gestiona CRUD en la colección /api_keys de Firestore.
 * El value de cada key se genera con formato "sk_<domain>_<hex>" y se almacena completo.
 */

const { v4: uuidv4 } = require('uuid');
const fs = require('../services/firestore');

const COLLECTION = 'api_keys';

/**
 * Entrada:  domain_ids {string[]} — lista de domain_ids para los que la key es válida
 * Proceso:  Genera un key_id (uuid) y un value con formato "sk_<primer_domain>_<hex16>".
 *           Escribe el documento en Firestore con active=true.
 * Salida:   {object} { key_id, value, active, domain_ids } — value completo, solo en creación
 */
async function createApiKey(domain_ids) {
  const key_id = uuidv4();
  const prefix = domain_ids[0] ? domain_ids[0].slice(0, 10) : 'key';
  const value = `sk_${prefix}_${uuidv4().replace(/-/g, '').slice(0, 32)}`;

  const data = { value, active: true, domain_ids: domain_ids || [] };
  await fs.setDoc(COLLECTION, key_id, data);

  return { key_id, ...data };
}

/**
 * Entrada:  Ninguna
 * Proceso:  Lista todas las API keys; omite el campo value completo por seguridad,
 *           mostrando solo los primeros 8 caracteres seguidos de "..."
 * Salida:   {Array<object>} [{ key_id, value_preview, active, domain_ids }]
 */
async function listApiKeys() {
  const docs = await fs.listDocs(COLLECTION);
  return docs.map((d) => ({
    key_id: d.id,
    value_preview: d.value ? `${d.value.slice(0, 8)}...` : null,
    active: d.active,
    domain_ids: d.domain_ids,
  }));
}

/**
 * Entrada:  key_id {string}
 * Proceso:  Marca la API key como inactiva en Firestore (soft delete).
 *           Se prefiere soft delete para mantener auditoría de keys usadas.
 * Salida:   {void}
 */
async function deleteApiKey(key_id) {
  await fs.updateDoc(COLLECTION, key_id, { active: false });
}

/**
 * Entrada:  value {string} — valor del header x-api-key
 *           domain_id {string} — dominio para el cual se quiere validar la key
 * Proceso:  Busca en Firestore la key cuyo campo value coincide con el header,
 *           verifica que esté activa y que domain_id esté en su domain_ids.
 * Salida:   {object} documento de la key si es válida
 *           Lanza Error 401 si la key no existe, está inactiva, o no cubre el dominio
 */
async function validateApiKey(value, domain_id) {
  const docs = await fs.queryDocs(COLLECTION, 'value', '==', value);
  const key = docs[0];

  if (!key || !key.active) {
    const err = new Error('Invalid or inactive API key');
    err.status = 401;
    throw err;
  }

  if (!key.domain_ids.includes(domain_id)) {
    const err = new Error('API key not authorized for this domain');
    err.status = 403;
    throw err;
  }

  return key;
}

module.exports = { createApiKey, listApiKeys, deleteApiKey, validateApiKey };

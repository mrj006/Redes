/**
 * Lógica de negocio para dominios.
 * Gestiona CRUD en la colección /domains de Firestore y la verificación
 * de propiedad mediante TXT record DNS.
 */

const dns = require('dns').promises;
const { v4: uuidv4 } = require('uuid');
const fs = require('../services/firestore');

const COLLECTION = 'domains';

/**
 * Entrada:  name {string} — nombre del dominio (ej. "apache.local")
 *           max_size_mb {number} — tamaño máximo de caché en MB
 * Proceso:  Genera un domain_id (slug del nombre), un txt_record único para
 *           verificación de propiedad, y escribe el documento en Firestore
 *           con verified=false.
 * Salida:   {object} documento creado: { domain_id, name, max_size_mb, txt_record, verified }
 */
async function createDomain(name, max_size_mb) {
  const domain_id = name.replace(/[^a-z0-9]/gi, '-').toLowerCase();
  const txt_record = `proxycache-verify=${uuidv4().replace(/-/g, '').slice(0, 16)}`;

  const data = { name, max_size_mb, txt_record, verified: false };
  await fs.setDoc(COLLECTION, domain_id, data);

  return { domain_id, ...data };
}

/**
 * Entrada:  Ninguna
 * Proceso:  Lista todos los documentos de la colección /domains
 * Salida:   {Array<object>} lista de dominios con su domain_id
 */
async function listDomains() {
  const docs = await fs.listDocs(COLLECTION);
  return docs.map((d) => ({ domain_id: d.id, ...d }));
}

/**
 * Entrada:  domain_id {string}
 * Proceso:  Lee el documento del dominio desde Firestore
 * Salida:   {object} datos del dominio, o null si no existe
 */
async function getDomain(domain_id) {
  const doc = await fs.getDoc(COLLECTION, domain_id);
  if (!doc) return null;
  return { domain_id: doc.id, ...doc };
}

/**
 * Entrada:  domain_id {string}, max_size_mb {number}
 * Proceso:  Actualiza el campo max_size_mb en Firestore (name y txt_record son inmutables)
 * Salida:   {object} { domain_id, max_size_mb }
 */
async function updateDomain(domain_id, max_size_mb) {
  await fs.updateDoc(COLLECTION, domain_id, { max_size_mb });
  return { domain_id, max_size_mb };
}

/**
 * Entrada:  domain_id {string}
 * Proceso:  Elimina todas las URLs de la subcolección /urls del dominio y luego
 *           elimina el documento del dominio en Firestore.
 * Salida:   {void}
 */
async function deleteDomain(domain_id) {
  await fs.deleteAllSubDocs(COLLECTION, domain_id, 'urls');
  await fs.deleteDoc(COLLECTION, domain_id);
}

/**
 * Entrada:  domain_id {string}
 * Proceso:  Obtiene el dominio desde Firestore, resuelve los TXT records del nombre DNS
 *           usando dns.promises.resolveTxt(), busca si alguno contiene el txt_record
 *           almacenado. Si coincide, actualiza verified=true en Firestore.
 * Salida:   {boolean} true si se verificó, lanza Error si no se encontró el TXT record
 */
async function verifyDomain(domain_id) {
  const domain = await fs.getDoc(COLLECTION, domain_id);
  if (!domain) {
    const err = new Error('Domain not found');
    err.status = 404;
    throw err;
  }

  let records;
  try {
    records = await dns.resolveTxt(domain.name);
  } catch {
    const err = new Error('DNS lookup failed — TXT record not found');
    err.status = 400;
    throw err;
  }

  // resolveTxt devuelve Array<Array<string>>; aplanamos para comparar
  const flat = records.flat();
  if (!flat.includes(domain.txt_record)) {
    const err = new Error('TXT record not found in DNS');
    err.status = 400;
    throw err;
  }

  await fs.updateDoc(COLLECTION, domain_id, { verified: true });
  return true;
}

module.exports = { createDomain, listDomains, getDomain, updateDomain, deleteDomain, verifyDomain };

/**
 * CRUD de overrides de geolocalización en la colección ip2city.
 *
 * geoService.lookupIp consulta esta colección ANTES que el MMDB, así que
 * un override aquí fuerza el país de una IP. Sirve para demostrar el
 * geo-routing del DNS Interceptor sin clientes en múltiples países:
 * se mapea la IP de prueba al país deseado y el record geo devuelve el
 * cache de ese país.
 *
 * Doc id = la IP. Forma del documento: { IP, Country, Code } (igual a la
 * que escribe geoService en su cache write-on-miss).
 */

const fsDb = require('./firestore');

const COLLECTION = process.env.IP2LOCATION_FIRESTORE_COLLECTION || 'ip2city';

/**
 * Entrada:  Ninguna
 * Proceso:  Lista todos los overrides/cache de ip2city.
 * Salida:   {Array<object>} [{ id, IP, Country, Code }]
 */
async function listOverrides() {
  return fsDb.listDocs(COLLECTION);
}

/**
 * Entrada:  ip {string}
 * Proceso:  Lee un override de ip2city por IP.
 * Salida:   {object|null} { id, IP, Country, Code } o null si no existe.
 */
async function getOverride(ip) {
  return fsDb.getDoc(COLLECTION, ip);
}

/**
 * Entrada:  { ip, country, code }
 * Proceso:  Crea o sobreescribe el override de una IP. El code se
 *           normaliza a mayúsculas (ISO 3166-1 alpha-2).
 * Salida:   {object} { IP, Country, Code } persistido.
 */
async function setOverride({ ip, country, code }) {
  const data = { IP: ip, Country: country, Code: code.toUpperCase() };
  await fsDb.setDoc(COLLECTION, ip, data);
  return data;
}

/**
 * Entrada:  ip {string}
 * Proceso:  Elimina el override de una IP. Lanza 404 si no existe.
 * Salida:   {void}
 */
async function deleteOverride(ip) {
  const existing = await fsDb.getDoc(COLLECTION, ip);
  if (!existing) {
    const err = new Error('ip2city override not found');
    err.status = 404;
    throw err;
  }
  await fsDb.deleteDoc(COLLECTION, ip);
}

module.exports = { listOverrides, getOverride, setOverride, deleteOverride };

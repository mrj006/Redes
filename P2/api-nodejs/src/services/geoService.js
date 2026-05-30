/**
 * Lookup de geolocalización por IP. Cache de dos niveles:
 *   1. Firestore /ip2city — hit rápido para IPs ya vistas.
 *   2. MMDB file en Firebase Storage — fallback completo (800k entries).
 *      Tras un miss en Firestore + hit en MMDB, escribe fire-and-forget
 *      al Firestore para acelerar la próxima consulta de la misma IP.
 *
 * El MMDB se descarga una vez (cold start) a /tmp y se mantiene abierto
 * en memoria entre invocaciones del proceso (Vercel reusa instancias
 * tibias por minutos).
 */

const fs = require('fs');
const path = require('path');
const maxmind = require('maxmind');

const fsDb = require('./firestore');
const { storageBucket } = require('../config/firebase');

const COLLECTION = process.env.IP2LOCATION_FIRESTORE_COLLECTION || 'ip2city';
const STORAGE_FILE = process.env.IP2CITY_BUCKET_FILENAME;
const LOCAL_FILE = process.env.IP2CITY_LOCAL_FILENAME || '/tmp/ip2city.mmdb';

let mmdbReader = null;
let mmdbPromise = null;

/**
 * Devuelve el reader MMDB, inicializándolo si hace falta. Concurrencia
 * segura: si dos requests entran simultáneos al cold start, el segundo
 * espera al promise del primero en vez de descargar dos veces.
 */
async function getMMDBReader() {
  if (mmdbReader) return mmdbReader;
  if (mmdbPromise) return mmdbPromise;

  mmdbPromise = (async () => {
    if (!STORAGE_FILE) {
      throw new Error('IP2CITY_BUCKET_FILENAME env var must be set');
    }
    if (!fs.existsSync(LOCAL_FILE)) {
      const dir = path.dirname(LOCAL_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      await storageBucket.file(STORAGE_FILE).download({ destination: LOCAL_FILE });
    }
    mmdbReader = await maxmind.open(LOCAL_FILE);
    return mmdbReader;
  })();

  try {
    return await mmdbPromise;
  } finally {
    mmdbPromise = null;
  }
}

/**
 * Entrada:  ip {string} — IP literal (ej. "8.8.8.8")
 * Proceso:  Busca en Firestore; si miss, busca en MMDB y escribe el
 *           resultado a Firestore fire-and-forget. Si MMDB tampoco la
 *           tiene, devuelve null.
 * Salida:   {object|null} { ip, country, code } en lowercase, o null si
 *           no se pudo geolocalizar en ninguna fuente.
 */
async function lookupIp(ip) {
  const cached = await fsDb.getDoc(COLLECTION, ip);
  if (cached && cached.Country && cached.Code) {
    return { ip, country: cached.Country, code: cached.Code };
  }

  const reader = await getMMDBReader();
  const result = reader.get(ip);
  if (!result || !result.country || !result.country.iso_code) {
    return null;
  }

  const country = (result.country.names && result.country.names.en) || result.country.iso_code;
  const code = result.country.iso_code;

  // Fire-and-forget: cachear para próxima vez sin bloquear la respuesta.
  fsDb
    .setDoc(COLLECTION, ip, { IP: ip, Country: country, Code: code })
    .catch((err) => console.error(`failed to cache ip2city for ${ip}:`, err.message));

  return { ip, country, code };
}

module.exports = { lookupIp, getMMDBReader };

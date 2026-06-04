/**
 * Endpoints de compatibilidad para el DNS Interceptor (Rust).
 *
 * El Interceptor fue construido contra un contrato propio (/api/exists e
 * /api/ip2country, con formas de respuesta específicas) distinto al del
 * resto del API (/api/geo). Estos alias públicos satisfacen ese contrato
 * reusando los servicios existentes, sin tocar el binario del DNS.
 *
 * GET /api/ip2country?ip=<ip>   → { response: "<código_país>" }
 * GET /api/exists?name=<dominio> → { "<país>": "<ip_cache>", ... }
 */

const { Router } = require('express');
const net = require('net');
const geoService = require('../services/geoService');
const geoZoneService = require('../services/geoZoneService');
const domainService = require('../services/domainService');

const router = Router();

/**
 * Extrae un IP literal de un cache_url (ej. "http://1.2.3.4:8080" → "1.2.3.4").
 * Devuelve null si el host no es un IP: un hostname no sirve para un record A.
 */
function extractIp(cacheUrl) {
  if (!cacheUrl) return null;
  try {
    const host = new URL(cacheUrl).hostname;
    return net.isIP(host) ? host : null;
  } catch {
    return net.isIP(cacheUrl) ? cacheUrl : null;
  }
}

/**
 * Convierte el nombre de dominio (posible FQDN con punto final) al doc id
 * que usa domainService. El DNS manda "example.com." con punto final; hay
 * que quitarlo antes de slugificar o el id quedaría con un guión de más.
 */
function domainNameToId(rawName) {
  return rawName
    .replace(/\.+$/, '')
    .replace(/[^a-z0-9]/gi, '-')
    .toLowerCase();
}

/**
 * Entrada:  query.ip {string} — IP literal v4 o v6
 * Proceso:  Geolocaliza la IP reusando geoService.lookupIp.
 * Salida:   200 { response: "<código_país>" }  (el DNS lee res["response"])
 *           400 si falta o es inválida la IP  |  404 si no se geolocaliza
 */
router.get('/ip2country', async (req, res, next) => {
  const { ip } = req.query;
  if (!ip || !net.isIP(ip)) {
    return res.status(400).json({ error: 'invalid or missing ip query param' });
  }

  try {
    const result = await geoService.lookupIp(ip);
    if (!result) return res.status(404).json({ error: 'IP not found' });
    res.json({ response: result.code });
  } catch (err) {
    next(err);
  }
});

/**
 * Entrada:  query.name {string} — nombre de dominio (FQDN con o sin punto final)
 * Proceso:  Verifica si el dominio está registrado. Si lo está, arma un mapa
 *           país→IP de cache desde geo_zones (solo entradas cuyo cache_url
 *           resuelve a un IP literal).
 * Salida:   200 { "<país>": "<ip>", ... }  — vacío {} si el dominio no existe
 *           (el DNS interpreta el mapa vacío como "reenviar al DNS externo")
 *
 * Seguridad: este endpoint es público (sin auth) a propósito. El DNS
 * Interceptor no transporta credenciales, y los IPs de cache que devuelve
 * son públicos por diseño: el propio DNS los entrega a cualquier cliente
 * vía resolución normal (nslookup), y son IPs de LoadBalancer a las que el
 * cliente se conecta directo. No expone secretos; la única señal marginal
 * es si un dominio está registrado o no. Para un endurecimiento futuro se
 * podría exigir un header compartido enviado por el Interceptor.
 */
router.get('/exists', async (req, res, next) => {
  const { name } = req.query;
  if (!name) return res.status(400).json({ error: 'missing name query param' });

  const domain_id = domainNameToId(name);

  try {
    const domain = await domainService.getDomain(domain_id);
    if (!domain) return res.json({});

    const zones = await geoZoneService.listZones();
    const caches = {};
    for (const zone of zones) {
      const ip = extractIp(zone.cache_url);
      if (ip) caches[zone.country_code] = ip;
    }
    res.json(caches);
  } catch (err) {
    next(err);
  }
});

module.exports = router;

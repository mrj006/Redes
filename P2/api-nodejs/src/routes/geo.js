/**
 * Rutas de geolocalización por IP. Consumido principalmente por el DNS
 * Interceptor para decidir a qué caché zonal enrutar cada request según
 * el país de origen de la IP del cliente.
 *
 * GET /api/geo/:ip
 *
 * Sin autenticación: es un endpoint de read-only sobre datos no sensibles
 * (mapeo IP→país), llamado por servicios internos. Si se desea cerrar
 * en el futuro, agregar middleware acá.
 */

const net = require('net');
const { Router } = require('express');
const geoService = require('../services/geoService');

const router = Router();

/**
 * Entrada:  params.ip {string} — IP literal v4 o v6
 * Proceso:  Valida el formato de la IP, llama a geoService.lookupIp
 *           (Firestore → MMDB con write-on-miss fire-and-forget).
 * Salida:   200 { ip, country, code }
 *           400 si la IP no es válida
 *           404 si no se encontró en ninguna fuente
 *           500 si hubo un error de infraestructura
 */
router.get('/:ip', async (req, res, next) => {
  const { ip } = req.params;
  if (!net.isIP(ip)) {
    return res.status(400).json({ error: 'invalid IP address' });
  }

  try {
    const result = await geoService.lookupIp(ip);
    if (!result) {
      return res.status(404).json({ error: 'IP not found in geolocation database' });
    }
    res.json(result);
  } catch (err) {
    next(err);
  }
});

module.exports = router;

/**
 * Entrada:  Ninguna (factory sin argumentos)
 * Proceso:  Configura la aplicación Express: parseo JSON, rutas agrupadas por recurso,
 *           y manejador global de errores. No llama app.listen() para que Jest y Vercel
 *           puedan importar la app sin abrir un puerto.
 * Salida:   Instancia de Express lista para montar en server.js o api/index.js
 */

require('dotenv').config();

const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth');
const domainsRoutes = require('./routes/domains');
const urlsRoutes = require('./routes/urls');
const usersRoutes = require('./routes/users');
const apikeysRoutes = require('./routes/apikeys');
const cacheRoutes = require('./routes/cache');
const geoZonesRoutes = require('./routes/geoZones');
const geoRoutes = require('./routes/geo');
const dnsCompatRoutes = require('./routes/dnsCompat');
const ip2cityRoutes = require('./routes/ip2city');

const app = express();

// CORS abierto: el UI (otro origen en Vercel) y las cachés llaman al API
// desde el browser/servicios. Para producción real se restringiría el origin.
app.use(cors());
app.use(express.json());

app.use('/api/auth', authRoutes);
app.use('/api/domains', domainsRoutes);
app.use('/api/domains', urlsRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/apikeys', apikeysRoutes);
app.use('/api/cache', cacheRoutes);
app.use('/api/geo', geoZonesRoutes);
app.use('/api/geo', geoRoutes);
app.use('/api', dnsCompatRoutes);
app.use('/api/ip2city', ip2cityRoutes);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

module.exports = app;

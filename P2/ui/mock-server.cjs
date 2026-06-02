// mock-server.cjs
// Uso: node mock-server.cjs
// Requiere: npm install express cors

const express = require('express')
const cors = require('cors')
const app = express()
app.use(cors())
app.use(express.json())

// ─── Token mock ────────────────────────────────────────────────────────────────
// Header: eyJ... es un JWT fake que expira en 2099
// payload: { "username": "admin", "exp": 4102444800 }
const TOKEN =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
  'eyJ1c2VybmFtZSI6ImFkbWluIiwiZXhwIjo0MTAyNDQ0ODAwfQ.' +
  'MOCK_SIGNATURE'

// ─── Datos en memoria ─────────────────────────────────────────────────────────
// El campo max_size_mb vive por URL ahora, no por dominio (PDF: "Para cada URL,
// se deberá definir tamaño de caché"). El dominio solo tiene nombre + estado
// de verificación + el TXT record para la prueba de propiedad.
let domains = [
  {
    domain_id: 'd1',
    name: 'ejemplo.com',
    verified: true,
    txt_record: 'proxy-verify=abc123',
  },
  {
    domain_id: 'd2',
    name: 'prueba.tec.ac.cr',
    verified: false,
    txt_record: 'proxy-verify=xyz789',
  },
]

let users = [
  { username: 'admin', domain_ids: ['d1'], active: true },
  { username: 'user1', domain_ids: ['d2'], active: false },
]

let apikeys = [
  {
    key_id: 'k1',
    domain_ids: ['d1'],
    active: true,
    value_preview: 'sk-mockkey1...',
    created_at: new Date().toISOString(),
  },
]

// urls por domain_id. Schema canónico:
//   { url_id, pattern, ttl_secs, max_size_mb, extensions[], policy, auth[] }
// policy: "LRU" | "LFU" | "FIFO" | "MRU" | "Random"
// auth:   subset de ["apikey", "user-pass"]
let urls = {
  d1: [
    {
      url_id: 'u1',
      pattern: '/api/*',
      ttl_secs: 300,
      max_size_mb: 10,
      extensions: ['json'],
      policy: 'LRU',
      auth: ['apikey'],
    },
  ],
  d2: [],
}

let geoZones = [
  { id: 'CR', country_code: 'CR', country_name: 'Costa Rica',   cache_url: 'http://zonal-cache-1:8080', algorithm: 'LRU' },
  { id: 'US', country_code: 'US', country_name: 'United States', cache_url: 'http://zonal-cache-2:8080', algorithm: 'LFU' },
]

// ─── Helpers ──────────────────────────────────────────────────────────────────
function uid() {
  return Math.random().toString(36).slice(2, 9)
}

// ─── Auth ─────────────────────────────────────────────────────────────────────
app.post('/api/auth/login',    (req, res) => res.json({ token: TOKEN }))
app.post('/api/auth/register', (req, res) => res.json({ username: req.body.username }))
app.post('/api/auth/logout',   (req, res) => res.json({ message: 'ok' }))

// ─── Domains ──────────────────────────────────────────────────────────────────
app.get('/api/domains', (req, res) => res.json(domains))

app.get('/api/domains/:id', (req, res) => {
  const d = domains.find((x) => x.domain_id === req.params.id)
  if (!d) return res.status(404).json({ error: 'Domain not found' })
  res.json(d)
})

app.post('/api/domains', (req, res) => {
  const id = uid()
  const domain = {
    domain_id: id,
    name: req.body.name,
    verified: false,
    txt_record: `proxy-verify=${uid()}`,
  }
  domains.push(domain)
  res.status(201).json(domain)
})

app.put('/api/domains/:id', (req, res) => {
  const idx = domains.findIndex((x) => x.domain_id === req.params.id)
  if (idx === -1) return res.status(404).json({ error: 'Domain not found' })
  // No permitimos cambiar domain_id / txt_record. Solo name y verified si llegan.
  const { domain_id, txt_record, ...rest } = req.body
  domains[idx] = { ...domains[idx], ...rest }
  res.json(domains[idx])
})

app.delete('/api/domains/:id', (req, res) => {
  domains = domains.filter((x) => x.domain_id !== req.params.id)
  delete urls[req.params.id]
  res.json({ success: true })
})

app.post('/api/domains/:id/verify', (req, res) => {
  const idx = domains.findIndex((x) => x.domain_id === req.params.id)
  if (idx === -1) return res.status(404).json({ error: 'Domain not found' })
  domains[idx].verified = true
  res.json({ verified: true, domain: domains[idx] })
})

// ─── URLs (dentro de un dominio) ─────────────────────────────────────────────
app.get('/api/domains/:domain_id/urls', (req, res) => {
  res.json(urls[req.params.domain_id] || [])
})

app.post('/api/domains/:domain_id/urls', (req, res) => {
  const { domain_id } = req.params
  if (!urls[domain_id]) urls[domain_id] = []
  // Espera: { pattern, ttl_secs, max_size_mb, extensions, policy, auth }
  const url = { url_id: uid(), ...req.body }
  urls[domain_id].push(url)
  res.status(201).json(url)
})

app.put('/api/domains/:domain_id/urls/:url_id', (req, res) => {
  const { domain_id, url_id } = req.params
  const list = urls[domain_id] || []
  const idx = list.findIndex((u) => u.url_id === url_id)
  if (idx === -1) return res.status(404).json({ error: 'URL not found' })
  list[idx] = { ...list[idx], ...req.body }
  res.json(list[idx])
})

app.delete('/api/domains/:domain_id/urls/:url_id', (req, res) => {
  const { domain_id, url_id } = req.params
  if (urls[domain_id]) {
    urls[domain_id] = urls[domain_id].filter((u) => u.url_id !== url_id)
  }
  res.json({ success: true })
})

// ─── Users ────────────────────────────────────────────────────────────────────
app.get('/api/users', (req, res) => res.json(users))

app.post('/api/users', (req, res) => {
  if (users.find((u) => u.username === req.body.username)) {
    return res.status(409).json({ error: 'Ya existe un usuario con ese nombre' })
  }
  const user = {
    username: req.body.username,
    active: req.body.active ?? true,
    domain_ids: req.body.domain_ids || [],
  }
  users.push(user)
  res.status(201).json(user)
})

app.put('/api/users/:username', (req, res) => {
  const idx = users.findIndex((u) => u.username === req.params.username)
  if (idx === -1) return res.status(404).json({ error: 'User not found' })
  users[idx] = { ...users[idx], ...req.body }
  res.json(users[idx])
})

app.delete('/api/users/:username', (req, res) => {
  users = users.filter((u) => u.username !== req.params.username)
  res.json({ success: true })
})

// ─── API Keys ─────────────────────────────────────────────────────────────────
app.get('/api/apikeys', (req, res) => res.json(apikeys))

app.post('/api/apikeys', (req, res) => {
  const raw = `sk-${uid()}${uid()}`
  const key_id = uid()
  const value_preview = raw.slice(0, 12) + '...'
  const created_at = new Date().toISOString()

  // Devuelve el valor completo solo en la respuesta de creación (la UI lo muestra
  // una sola vez al usuario en el modal de revelación).
  const created = {
    key_id,
    domain_ids: req.body.domain_ids || [],
    active: true,
    created_at,
    value: raw,
    value_preview,
  }
  // En la lista persistente NO guardamos el value crudo, solo el preview.
  apikeys.push({
    key_id,
    domain_ids: created.domain_ids,
    active: true,
    created_at,
    value_preview,
  })
  res.status(201).json(created)
})

app.delete('/api/apikeys/:key_id', (req, res) => {
  // Filtra por key_id (el campo del documento). El handler anterior
  // filtraba por k.id, que no existe, así que el delete era un no-op.
  apikeys = apikeys.filter((k) => k.key_id !== req.params.key_id)
  res.json({ success: true })
})

// ─── Geo Zones ────────────────────────────────────────────────────────────────
app.get('/api/geo/zones', (req, res) => res.json(geoZones))

app.post('/api/geo/zones', (req, res) => {
  const { country_code, country_name, cache_url, algorithm } = req.body
  if (!country_code || !country_name || !cache_url) {
    return res.status(400).json({ error: 'country_code, country_name y cache_url son requeridos' })
  }
  if (geoZones.find((z) => z.id === country_code.toUpperCase())) {
    return res.status(409).json({ error: 'Ya existe una zona para ese país' })
  }
  const zone = {
    id: country_code.toUpperCase(),
    country_code: country_code.toUpperCase(),
    country_name,
    cache_url,
    algorithm: algorithm || 'LRU',
  }
  geoZones.push(zone)
  res.status(201).json(zone)
})

app.put('/api/geo/zones/:id', (req, res) => {
  const idx = geoZones.findIndex((z) => z.id === req.params.id.toUpperCase())
  if (idx === -1) return res.status(404).json({ error: 'Zona no encontrada' })
  // id y country_code son inmutables (el doc se llama por país).
  geoZones[idx] = {
    ...geoZones[idx],
    ...req.body,
    id: geoZones[idx].id,
    country_code: geoZones[idx].country_code,
  }
  res.json(geoZones[idx])
})

app.delete('/api/geo/zones/:id', (req, res) => {
  const id = req.params.id.toUpperCase()
  const exists = geoZones.find((z) => z.id === id)
  if (!exists) return res.status(404).json({ error: 'Zona no encontrada' })
  geoZones = geoZones.filter((z) => z.id !== id)
  res.json({ success: true })
})

// Lookup IP (mismo contrato que el backend real)
app.get('/api/geo/:ip', (req, res) => {
  res.json({ ip: req.params.ip, country: 'Costa Rica', code: 'CR' })
})

// ─── Start ────────────────────────────────────────────────────────────────────
app.listen(3000, () => {
  console.log('')
  console.log('  Mock server corriendo en http://localhost:3000')
  console.log('')
  console.log('  Endpoints disponibles:')
  console.log('  POST   /api/auth/login')
  console.log('  POST   /api/auth/register')
  console.log('  POST   /api/auth/logout')
  console.log('  GET    /api/domains')
  console.log('  GET    /api/domains/:id')
  console.log('  POST   /api/domains')
  console.log('  PUT    /api/domains/:id')
  console.log('  DELETE /api/domains/:id')
  console.log('  POST   /api/domains/:id/verify')
  console.log('  GET    /api/domains/:id/urls')
  console.log('  POST   /api/domains/:id/urls')
  console.log('  PUT    /api/domains/:id/urls/:url_id')
  console.log('  DELETE /api/domains/:id/urls/:url_id')
  console.log('  GET    /api/users')
  console.log('  POST   /api/users')
  console.log('  PUT    /api/users/:username')
  console.log('  DELETE /api/users/:username')
  console.log('  GET    /api/apikeys')
  console.log('  POST   /api/apikeys')
  console.log('  DELETE /api/apikeys/:key_id')
  console.log('  GET    /api/geo/zones')
  console.log('  POST   /api/geo/zones')
  console.log('  PUT    /api/geo/zones/:id')
  console.log('  DELETE /api/geo/zones/:id')
  console.log('  GET    /api/geo/:ip')
  console.log('')
})

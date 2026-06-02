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
let domains = [
  {
    domain_id: 'd1',
    name: 'ejemplo.com',
    max_size_mb: 100,
    verified: true,
    txt_record: 'proxy-verify=abc123',
  },
  {
    domain_id: 'd2',
    name: 'prueba.tec.ac.cr',
    max_size_mb: 50,
    verified: false,
    txt_record: 'proxy-verify=xyz789',
  },
]

let users = [
  { username: 'admin', email: 'admin@tec.ac.cr', domain_ids: ['d1'], active: true, role: 'admin' },
  { username: 'user1', email: 'user1@tec.ac.cr', domain_ids: ['d2'], active: false, role: 'viewer' },
]

let apikeys = [
  { key_id: 'k1', name: 'Key de prueba', domain_ids: ['d1'], active: true, value_preview: 'sk-mockkey1...', created_at: new Date().toISOString() },
]

// urls por domain_id
let urls = {
  d1: [
    {
      url_id: 'u1',
      domain_id: 'd1',
      pattern: '/api/*',
      ttl: 300,
      cache_size_mb: 10,
      file_types: ['json'],
      replacement: 'LRU',
      auth_type: 'api_key',
    },
  ],
  d2: [],
}

let geoZones = [
  { id: 'CR', country_code: 'CR', country_name: 'Costa Rica',  cache_url: 'http://zonal-cache-1:8080', algorithm: 'LRU' },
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
    max_size_mb: req.body.max_size_mb || 100,
    verified: false,
    txt_record: `proxy-verify=${uid()}`,
  }
  domains.push(domain)
  res.status(201).json(domain)
})

app.put('/api/domains/:id', (req, res) => {
  const idx = domains.findIndex((x) => x.domain_id === req.params.id)
  if (idx === -1) return res.status(404).json({ error: 'Domain not found' })
  domains[idx] = { ...domains[idx], ...req.body }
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
  const url = { url_id: uid(), domain_id, ...req.body }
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
    password: req.body.password,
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
  const key = {
    key_id,
    name: req.body.name,
    domain_ids: req.body.domain_ids || [],
    active: true,
    created_at: new Date().toISOString(),
    value: raw,
    value_preview,
  }
  apikeys.push({
    key_id: key.key_id,
    name: key.name,
    domain_ids: key.domain_ids,
    active: key.active,
    created_at: key.created_at,
    value_preview: key.value_preview,
  })
  res.status(201).json(key)
})

app.delete('/api/apikeys/:id', (req, res) => {
  apikeys = apikeys.filter((k) => k.id !== req.params.id)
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
  const idx = geoZones.findIndex((z) => z.id === req.params.id)
  if (idx === -1) return res.status(404).json({ error: 'Zona no encontrada' })
  geoZones[idx] = { ...geoZones[idx], ...req.body, id: geoZones[idx].id, country_code: geoZones[idx].country_code }
  res.json(geoZones[idx])
})

app.delete('/api/geo/zones/:id', (req, res) => {
  const exists = geoZones.find((z) => z.id === req.params.id)
  if (!exists) return res.status(404).json({ error: 'Zona no encontrada' })
  geoZones = geoZones.filter((z) => z.id !== req.params.id)
  res.json({ success: true })
})

// Lookup IP (el que ya existe en el backend real)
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
  console.log('  DELETE /api/apikeys/:id')
  console.log('  GET    /api/geo/zones')
  console.log('  POST   /api/geo/zones')
  console.log('  PUT    /api/geo/zones/:id')
  console.log('  DELETE /api/geo/zones/:id')
  console.log('  GET    /api/geo/:ip')
  console.log('')
})

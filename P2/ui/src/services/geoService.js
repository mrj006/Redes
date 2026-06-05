// src/services/geoService.js
import api from './api'

const geoService = {
  // CRUD de zonas geográficas (país → caché zonal)
  getAll: () => api.get('/geo/zones').then((r) => r.data),

  create: (data) => api.post('/geo/zones', data).then((r) => r.data),

  update: (id, data) => api.put(`/geo/zones/${id}`, data).then((r) => r.data),

  delete: (id) => api.delete(`/geo/zones/${id}`).then((r) => r.data),

  // Lookup puntual de IP → país (usado por el DNS Interceptor, pero útil para debug en UI)
  lookup: (ip) => api.get(`/geo/${ip}`).then((r) => r.data),
}

export default geoService

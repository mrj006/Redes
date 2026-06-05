// src/services/domainService.js
import api from './api'

const domainService = {
  getAll: () => api.get('/domains').then((r) => r.data),

  getById: (id) => api.get(`/domains/${id}`).then((r) => r.data),

  create: (data) => api.post('/domains', data).then((r) => r.data),

  update: (id, data) => api.put(`/domains/${id}`, data).then((r) => r.data),

  delete: (id) => api.delete(`/domains/${id}`).then((r) => r.data),

  verify: (id) => api.post(`/domains/${id}/verify`).then((r) => r.data),
}

export default domainService

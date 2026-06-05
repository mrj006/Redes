// src/services/apikeyService.js
import api from './api'

const apikeyService = {
  getAll: () => api.get('/apikeys').then((r) => r.data),

  create: (data) => api.post('/apikeys', data).then((r) => r.data),

  delete: (keyId) => api.delete(`/apikeys/${keyId}`).then((r) => r.data),
}

export default apikeyService

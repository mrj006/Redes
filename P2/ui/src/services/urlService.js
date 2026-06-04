// src/services/urlService.js
import api from './api'

const urlService = {
  getAll: (domainId) =>
    api.get(`/domains/${domainId}/urls`).then((r) => r.data),

  getById: (domainId, urlId) =>
    api.get(`/domains/${domainId}/urls/${urlId}`).then((r) => r.data),

  create: (domainId, data) =>
    api.post(`/domains/${domainId}/urls`, data).then((r) => r.data),

  update: (domainId, urlId, data) =>
    api.put(`/domains/${domainId}/urls/${urlId}`, data).then((r) => r.data),

  delete: (domainId, urlId) =>
    api.delete(`/domains/${domainId}/urls/${urlId}`).then((r) => r.data),
}

export default urlService

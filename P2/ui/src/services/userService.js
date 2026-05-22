// src/services/userService.js
import api from './api'

const userService = {
  getAll: () => api.get('/users').then((r) => r.data),

  create: (data) => api.post('/users', data).then((r) => r.data),

  update: (username, data) =>
    api.put(`/users/${username}`, data).then((r) => r.data),

  delete: (username) =>
    api.delete(`/users/${username}`).then((r) => r.data),
}

export default userService

// src/services/authService.js
import api from './api'

const authService = {
  register: (username, password) =>
    api.post('/auth/register', { username, password }).then((r) => r.data),

  login: (username, password) =>
    api.post('/auth/login', { username, password }).then((r) => r.data),

  logout: () =>
    api.post('/auth/logout').then((r) => r.data).catch(() => null),
}

export default authService

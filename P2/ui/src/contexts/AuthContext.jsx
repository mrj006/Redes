// src/contexts/AuthContext.jsx
import { createContext, useCallback, useEffect, useReducer } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import authService from '../services/authService'

export const AuthContext = createContext(null)

function parseJwt(token) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]))
    return payload
  } catch {
    return null
  }
}

function isTokenValid(token) {
  if (!token) return false
  const payload = parseJwt(token)
  if (!payload) return false
  // Check expiry (exp is Unix seconds)
  if (payload.exp && Date.now() / 1000 > payload.exp) return false
  return true
}

const storedToken = localStorage.getItem('proxy_cache_token') || null
const initialState = isTokenValid(storedToken)
  ? {
      token: storedToken,
      user: { username: parseJwt(storedToken)?.username || 'Admin' },
      isAuthenticated: true,
    }
  : { token: null, user: null, isAuthenticated: false }

function reducer(state, action) {
  switch (action.type) {
    case 'INIT': {
      const { token } = action
      if (isTokenValid(token)) {
        const payload = parseJwt(token)
        return { token, user: { username: payload?.username || payload?.sub || 'Admin' }, isAuthenticated: true }
      }
      return { token: null, user: null, isAuthenticated: false }
    }
    case 'LOGIN': {
      const { token } = action
      const payload = parseJwt(token)
      return { token, user: { username: payload?.username || payload?.sub || 'Admin' }, isAuthenticated: true }
    }
    case 'LOGOUT':
      return { token: null, user: null, isAuthenticated: false }
    default:
      return state
  }
}

export function AuthProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState)
  const navigate = useNavigate()


  const login = useCallback(async (username, password) => {
    const data = await authService.login(username, password)
    const { token } = data
    localStorage.setItem('proxy_cache_token', token)
    dispatch({ type: 'LOGIN', token })
    navigate('/')
  }, [navigate])

  const logout = useCallback(async () => {
    try {
      await authService.logout()
    } catch { /* ignore */ }
    localStorage.removeItem('proxy_cache_token')
    dispatch({ type: 'LOGOUT' })
    navigate('/login')
  }, [navigate])

  // Listen for 401 redirects from api.js (storage event trick)
  useEffect(() => {
    const handleStorage = (e) => {
      if (e.key === 'proxy_cache_token' && !e.newValue) {
        dispatch({ type: 'LOGOUT' })
        toast.error('Sesión expirada. Por favor inicia sesión de nuevo.')
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  return (
    <AuthContext.Provider value={{ ...state, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

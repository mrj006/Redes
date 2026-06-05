// src/components/layout/Header.jsx
import { LogOut, Menu } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import ThemeToggle from '../ui/ThemeToggle'
import { useAuth } from '../../hooks/useAuth'

const TITLES = {
  '/': 'Dashboard',
  '/dominios': 'Dominios',
  '/usuarios': 'Usuarios',
  '/api-keys': 'API Keys',
}

function getTitle(pathname) {
  if (pathname.startsWith('/dominios/')) return 'Detalle de Dominio'
  return TITLES[pathname] || 'Panel de Administración'
}

export default function Header({ onMenuClick }) {
  const { user, logout } = useAuth()
  const { pathname } = useLocation()
  const initial = user?.username?.[0]?.toUpperCase() || 'A'

  return (
    <header
      className="h-16 flex items-center justify-between px-4 md:px-6 border-b shrink-0"
      style={{
        background: 'var(--bg-surface)',
        borderColor: 'var(--border-default)',
      }}
    >
      {/* Left */}
      <div className="flex items-center gap-3">
        <button
          onClick={onMenuClick}
          className="md:hidden p-2 rounded-lg"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Menu size={20} />
        </button>
        <h1 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
          {getTitle(pathname)}
        </h1>
      </div>

      {/* Right */}
      <div className="flex items-center gap-2">
        <ThemeToggle />

        {/* Avatar */}
        <div
          className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white select-none"
          style={{ background: 'var(--brand-primary)' }}
          title={user?.username}
        >
          {initial}
        </div>

        {/* Logout */}
        <button
          onClick={logout}
          className="p-2 rounded-lg transition-colors hover:opacity-70 flex items-center gap-1.5 text-xs font-medium"
          style={{ color: 'var(--text-secondary)' }}
          title="Cerrar sesión"
        >
          <LogOut size={15} />
          <span className="hidden sm:inline">Salir</span>
        </button>
      </div>
    </header>
  )
}

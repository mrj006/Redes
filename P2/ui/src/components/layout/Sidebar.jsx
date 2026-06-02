// src/components/layout/Sidebar.jsx
import { NavLink } from 'react-router-dom'
import { LayoutDashboard, Globe, Users, Key, Shield, MapPin } from 'lucide-react'

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/dominios', label: 'Dominios', icon: Globe },
  { to: '/usuarios', label: 'Usuarios', icon: Users },
  { to: '/api-keys', label: 'API Keys', icon: Key },
  { to: '/geo', label: 'Zonas Geo', icon: MapPin },
]

export default function Sidebar({ mobile, onClose }) {
  return (
    <aside
      className={`flex flex-col h-full w-60 border-r ${mobile ? '' : ''}`}
      style={{
        background: 'var(--bg-surface)',
        borderColor: 'var(--border-default)',
      }}
    >
      {/* Logo */}
      <div
        className="flex items-center gap-2.5 px-5 py-5 border-b"
        style={{ borderColor: 'var(--border-default)' }}
      >
        <div
          className="w-8 h-8 rounded-lg flex items-center justify-center"
          style={{ background: 'var(--brand-primary)' }}
        >
          <Shield size={16} className="text-white" />
        </div>
        <div>
          <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
            ProxyCache
          </div>
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Admin — IC7602
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 p-3 space-y-0.5">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={mobile ? onClose : undefined}
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
          >
            <Icon size={17} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Footer */}
      <div className="p-4 border-t" style={{ borderColor: 'var(--border-default)' }}>
        <p className="text-xs text-center" style={{ color: 'var(--text-muted)' }}>
          TEC · Redes · 2026
        </p>
      </div>
    </aside>
  )
}

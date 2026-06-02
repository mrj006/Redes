// src/pages/DashboardPage.jsx
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Globe, ShieldCheck, Users, Key, ArrowRight } from 'lucide-react'
import domainService from '../services/domainService'
import userService from '../services/userService'
import apikeyService from '../services/apikeyService'
import LoadingSpinner from '../components/ui/LoadingSpinner'

function StatCard({ icon: Icon, label, value, color, loading }) {
  return (
    <div className="card flex items-center gap-4">
      <div
        className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
        style={{ background: `color-mix(in srgb, ${color} 15%, transparent)` }}
      >
        <Icon size={20} style={{ color }} />
      </div>
      <div>
        {loading ? (
          <div className="w-8 h-6 rounded animate-pulse" style={{ background: 'var(--bg-subtle)' }} />
        ) : (
          <div className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {value}
          </div>
        )}
        <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
          {label}
        </div>
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const [data, setData] = useState({ domains: [], users: [], keys: [] })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([domainService.getAll(), userService.getAll(), apikeyService.getAll()])
      .then(([domains, users, keys]) => setData({ domains, users, keys }))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const verifiedCount = data.domains.filter((d) => d.verified).length
  const activeKeys = data.keys.filter((k) => k.active !== false).length
  const recentDomains = [...data.domains].slice(0, 5)

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={Globe} label="Total Dominios" value={data.domains.length} color="var(--brand-primary)" loading={loading} />
        <StatCard icon={ShieldCheck} label="Verificados" value={verifiedCount} color="var(--success)" loading={loading} />
        <StatCard icon={Users} label="Usuarios" value={data.users.length} color="var(--info)" loading={loading} />
        <StatCard icon={Key} label="API Keys Activas" value={activeKeys} color="var(--warning)" loading={loading} />
      </div>

      {/* Recent domains */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Dominios recientes
          </h2>
          <Link
            to="/dominios"
            className="text-xs font-medium flex items-center gap-1 hover:underline"
            style={{ color: 'var(--brand-primary)' }}
          >
            Ver todos <ArrowRight size={12} />
          </Link>
        </div>

        {loading ? (
          <LoadingSpinner className="py-8" />
        ) : recentDomains.length === 0 ? (
          <p className="text-sm py-8 text-center" style={{ color: 'var(--text-muted)' }}>
            No hay dominios registrados aún.
          </p>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border-default)' }}>
            {recentDomains.map((d) => (
              <div key={d.domain_id} className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold"
                    style={{ background: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
                  >
                    {d.name?.[0]?.toUpperCase()}
                  </div>
                  <div>
                    <div className="text-sm font-medium font-mono" style={{ color: 'var(--text-primary)' }}>
                      {d.name}
                    </div>
                    <div className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                      {d.domain_id}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {d.verified ? (
                    <span className="badge-success">Verificado</span>
                  ) : (
                    <span className="badge-warning">Pendiente</span>
                  )}
                  <Link
                    to={`/dominios/${d.domain_id}`}
                    className="text-xs btn-ghost py-1 px-2"
                    style={{ color: 'var(--brand-primary)', borderColor: 'var(--brand-primary)' }}
                  >
                    Ver
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

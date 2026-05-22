// src/pages/DomainDetailPage.jsx
import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { Plus, ChevronRight, ShieldCheck, Shield } from 'lucide-react'
import { useUrls } from '../hooks/useUrls'
import domainService from '../services/domainService'
import Button from '../components/ui/Button'
import LoadingSpinner from '../components/ui/LoadingSpinner'
import UrlTable from '../components/urls/UrlTable'
import UrlForm from '../components/urls/UrlForm'

export default function DomainDetailPage() {
  const { domain_id } = useParams()
  const { urls, loading, fetchUrls, createUrl, updateUrl, deleteUrl } = useUrls(domain_id)

  const [domain, setDomain] = useState(null)
  const [domainLoading, setDomainLoading] = useState(true)

  const [showForm, setShowForm] = useState(false)
  const [editData, setEditData] = useState(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    domainService.getById(domain_id)
      .then(setDomain)
      .catch(() => {})
      .finally(() => setDomainLoading(false))
    fetchUrls()
  }, [domain_id, fetchUrls])

  const openEdit = (url) => { setEditData(url); setShowForm(true) }
  const closeForm = () => { setShowForm(false); setEditData(null) }

  const handleSubmit = async (data) => {
    setSaving(true)
    try {
      if (editData) {
        await updateUrl(editData.url_id, data)
      } else {
        await createUrl(data)
      }
      closeForm()
    } catch { /* toast handled */ } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5 max-w-6xl">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--text-muted)' }}>
        <Link to="/dominios" className="hover:underline" style={{ color: 'var(--brand-primary)' }}>
          Dominios
        </Link>
        <ChevronRight size={14} />
        {domainLoading ? (
          <span className="w-24 h-4 rounded animate-pulse inline-block" style={{ background: 'var(--bg-subtle)' }} />
        ) : (
          <span className="font-mono" style={{ color: 'var(--text-primary)' }}>
            {domain?.name || domain_id}
          </span>
        )}
      </div>

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center"
            style={{ background: 'color-mix(in srgb, var(--brand-primary) 12%, transparent)' }}
          >
            {domain?.verified ? (
              <ShieldCheck size={20} style={{ color: 'var(--success)' }} />
            ) : (
              <Shield size={20} style={{ color: 'var(--warning)' }} />
            )}
          </div>
          <div>
            <h2 className="text-lg font-semibold font-mono" style={{ color: 'var(--text-primary)' }}>
              {domainLoading ? '—' : domain?.name}
            </h2>
            <div className="flex items-center gap-2 mt-0.5">
              {domain?.verified ? (
                <span className="badge-success">Verificado</span>
              ) : (
                <span className="badge-warning">Pendiente de verificación</span>
              )}
              {domain && (
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  · {domain.max_size_mb} MB máx.
                </span>
              )}
            </div>
          </div>
        </div>
        <Button onClick={() => setShowForm(true)}>
          <Plus size={16} /> Nueva URL
        </Button>
      </div>

      {/* URL table */}
      <div className="card p-0 overflow-hidden">
        <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: 'var(--border-default)' }}>
          <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Reglas de URL
          </h3>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {urls.length} regla{urls.length !== 1 ? 's' : ''}
          </span>
        </div>
        <UrlTable
          urls={urls}
          loading={loading}
          onEdit={openEdit}
          onDelete={deleteUrl}
        />
      </div>

      <UrlForm
        open={showForm}
        onClose={closeForm}
        onSubmit={handleSubmit}
        loading={saving}
        editData={editData}
      />
    </div>
  )
}

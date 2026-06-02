// src/components/urls/UrlTable.jsx
import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import Table from '../ui/Table'
import ConfirmDialog from '../ui/ConfirmDialog'

const POLICY_BADGE = {
  LRU: 'badge-info',
  LFU: 'badge-purple',
  FIFO: 'badge-orange',
  MRU: 'badge-warning',
  Random: 'badge-gray',
}

// El API espera policy en mayúsculas (LRU/LFU/FIFO/MRU) o Random (Title-case)
// pero docs viejos pueden traer minúsculas. Normalizamos para el badge.
function normalizePolicy(value) {
  if (!value) return ''
  const upper = String(value).toUpperCase()
  if (upper === 'RANDOM') return 'Random'
  return upper
}

const AUTH_LABEL = {
  apikey: 'API Key',
  'user-pass': 'Usuario/Contraseña',
}

export default function UrlTable({ urls, loading, onEdit, onDelete }) {
  const [confirmId, setConfirmId] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await onDelete(confirmId)
    } finally {
      setDeleting(false)
      setConfirmId(null)
    }
  }

  const columns = [
    {
      key: 'pattern',
      label: 'Patrón',
      render: (row) => (
        <code className="text-xs font-mono" style={{ color: 'var(--info)' }}>
          {row.pattern}
        </code>
      ),
    },
    {
      key: 'ttl_secs',
      label: 'TTL (s)',
      render: (row) => (
        <span className="font-mono text-xs">{row.ttl_secs}</span>
      ),
    },
    {
      key: 'max_size_mb',
      label: 'Tamaño',
      render: (row) => (
        <span className="font-mono text-xs">
          {row.max_size_mb != null ? `${row.max_size_mb} MB` : '—'}
        </span>
      ),
    },
    {
      key: 'policy',
      label: 'Política',
      render: (row) => {
        const canonical = normalizePolicy(row.policy)
        return (
          <span className={POLICY_BADGE[canonical] || 'badge-gray'}>
            {canonical || '—'}
          </span>
        )
      },
    },
    {
      key: 'extensions',
      label: 'Extensiones',
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          {(row.extensions || []).map((ext) => (
            <span
              key={ext}
              className="px-1.5 py-0.5 rounded text-xs font-mono"
              style={{
                background: 'var(--bg-subtle)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border-default)',
              }}
            >
              .{ext}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: 'auth',
      label: 'Auth',
      render: (row) => {
        const methods = row.auth || []
        if (methods.length === 0) {
          return <span className="badge-gray">Pública</span>
        }
        return (
          <div className="flex flex-wrap gap-1">
            {methods.map((m) => (
              <span
                key={m}
                className="px-1.5 py-0.5 rounded text-xs"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-secondary)',
                  border: '1px solid var(--border-default)',
                }}
              >
                {AUTH_LABEL[m] || m}
              </span>
            ))}
          </div>
        )
      },
    },
    {
      key: 'actions',
      label: 'Acciones',
      render: (row) => (
        <div className="flex items-center gap-1">
          <button
            onClick={() => onEdit(row)}
            className="p-1.5 rounded-lg hover:opacity-70 transition-colors"
            style={{ color: 'var(--text-muted)' }}
            title="Editar"
          >
            <Pencil size={14} />
          </button>
          <button
            onClick={() => setConfirmId(row.url_id)}
            className="p-1.5 rounded-lg hover:opacity-70 transition-colors"
            style={{ color: 'var(--danger)' }}
            title="Eliminar"
          >
            <Trash2 size={14} />
          </button>
        </div>
      ),
    },
  ]

  return (
    <>
      <Table
        columns={columns}
        data={urls}
        loading={loading}
        emptyMessage="No hay reglas de URL configuradas para este dominio"
      />
      <ConfirmDialog
        open={!!confirmId}
        onClose={() => setConfirmId(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="¿Eliminar regla de URL?"
        description="Esta acción no se puede deshacer."
      />
    </>
  )
}

// src/components/urls/UrlTable.jsx
import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import Table from '../ui/Table'
import ConfirmDialog from '../ui/ConfirmDialog'

const POLICY_BADGE = {
  lru: 'badge-info',
  lfu: 'badge-purple',
  fifo: 'badge-orange',
  mru: 'badge-warning',
  random: 'badge-gray',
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
      key: 'policy',
      label: 'Política',
      render: (row) => (
        <span className={POLICY_BADGE[row.policy] || 'badge-gray'}>
          {row.policy?.toUpperCase()}
        </span>
      ),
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

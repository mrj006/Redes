// src/components/apikeys/ApiKeyTable.jsx
import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import Table from '../ui/Table'
import ConfirmDialog from '../ui/ConfirmDialog'

export default function ApiKeyTable({ keys, loading, domains, onDelete }) {
  const [confirmId, setConfirmId] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const getDomainName = (id) => domains.find((d) => d.domain_id === id)?.name || id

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
      key: 'key_id',
      label: 'Key ID',
      render: (row) => (
        <code className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
          {row.key_id}
        </code>
      ),
    },
    {
      key: 'value_preview',
      label: 'Vista previa',
      render: (row) => {
        const raw = row.value_preview || row.value || ''
        const preview = raw.length > 12 ? raw.slice(0, 12) + '...' : raw
        return (
          <code className="text-xs font-mono" style={{ color: 'var(--info)' }}>
            {preview}
          </code>
        )
      },
    },
    {
      key: 'domain_ids',
      label: 'Dominios autorizados',
      render: (row) => {
        const ids = row.domain_ids || []
        const visible = ids.slice(0, 3)
        const extra = ids.length - visible.length
        return (
          <div className="flex flex-wrap gap-1">
            {visible.map((id) => (
              <span
                key={id}
                className="px-2 py-0.5 rounded text-xs font-mono"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-secondary)',
                  border: '1px solid var(--border-default)',
                }}
              >
                {getDomainName(id)}
              </span>
            ))}
            {extra > 0 && (
              <span className="badge-gray">+{extra} más</span>
            )}
            {ids.length === 0 && (
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Ninguno</span>
            )}
          </div>
        )
      },
    },
    {
      key: 'active',
      label: 'Estado',
      render: (row) =>
        row.active !== false ? (
          <span className="badge-success">Activa</span>
        ) : (
          <span className="badge-danger">Revocada</span>
        ),
    },
    {
      key: 'actions',
      label: 'Acciones',
      render: (row) => (
        <button
          onClick={() => setConfirmId(row.key_id)}
          className="p-1.5 rounded-lg hover:opacity-70 transition-colors flex items-center gap-1 text-xs font-medium"
          style={{ color: 'var(--danger)' }}
          title="Revocar"
        >
          <Trash2 size={14} />
          Revocar
        </button>
      ),
    },
  ]

  return (
    <>
      <Table
        columns={columns}
        data={keys}
        loading={loading}
        emptyMessage="No hay API Keys creadas"
      />
      <ConfirmDialog
        open={!!confirmId}
        onClose={() => setConfirmId(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="¿Revocar esta API Key?"
        description="La key quedará inactiva de forma permanente. Esta acción no se puede deshacer."
      />
    </>
  )
}

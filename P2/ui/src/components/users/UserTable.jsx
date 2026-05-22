// src/components/users/UserTable.jsx
import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import Table from '../ui/Table'
import ConfirmDialog from '../ui/ConfirmDialog'

export default function UserTable({ users, loading, domains, onEdit, onDelete }) {
  const [confirmUsername, setConfirmUsername] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const getDomainName = (id) => domains.find((d) => d.domain_id === id)?.name || id

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await onDelete(confirmUsername)
    } finally {
      setDeleting(false)
      setConfirmUsername(null)
    }
  }

  const columns = [
    {
      key: 'username',
      label: 'Usuario',
      render: (row) => (
        <span className="font-mono text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
          {row.username}
        </span>
      ),
    },
    {
      key: 'active',
      label: 'Estado',
      render: (row) =>
        row.active ? (
          <span className="badge-success">Activo</span>
        ) : (
          <span className="badge-danger">Inactivo</span>
        ),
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
              <span className="px-2 py-0.5 rounded text-xs badge-gray">+{extra} más</span>
            )}
            {ids.length === 0 && (
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Ninguno</span>
            )}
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
            onClick={() => setConfirmUsername(row.username)}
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
        data={users}
        loading={loading}
        emptyMessage="No hay usuarios registrados"
      />
      <ConfirmDialog
        open={!!confirmUsername}
        onClose={() => setConfirmUsername(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title={`¿Eliminar usuario "${confirmUsername}"?`}
        description="Esta acción no se puede deshacer."
      />
    </>
  )
}

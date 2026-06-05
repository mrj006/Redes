// src/components/geo/GeoZoneTable.jsx
import { Pencil, Trash2 } from 'lucide-react'
import Table from '../ui/Table'

const ALGO_COLORS = {
  LRU:    { color: 'var(--brand-primary)' },
  LFU:    { color: 'var(--info)' },
  FIFO:   { color: 'var(--success)' },
  MRU:    { color: 'var(--warning)' },
  Random: { color: 'var(--text-muted)' },
}

export default function GeoZoneTable({ zones, loading, onEdit, onDelete }) {
  const columns = [
    {
      key: 'country_code',
      label: 'País',
      render: (row) => (
        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center justify-center w-8 h-6 rounded text-xs font-bold font-mono border"
            style={{
              background: 'color-mix(in srgb, var(--brand-primary) 10%, transparent)',
              borderColor: 'color-mix(in srgb, var(--brand-primary) 30%, transparent)',
              color: 'var(--brand-primary)',
            }}
          >
            {row.country_code?.toUpperCase()}
          </span>
          <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
            {row.country_name}
          </span>
        </div>
      ),
    },
    {
      key: 'cache_url',
      label: 'URL del Zonal Cache',
      render: (row) => (
        <code className="text-xs font-mono" style={{ color: 'var(--info)' }}>
          {row.cache_url}
        </code>
      ),
    },
    {
      key: 'algorithm',
      label: 'Algoritmo',
      render: (row) => {
        const style = ALGO_COLORS[row.algorithm] || ALGO_COLORS.Random
        return (
          <span
            className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border"
            style={{
              color: style.color,
              borderColor: `color-mix(in srgb, ${style.color} 40%, transparent)`,
              background: `color-mix(in srgb, ${style.color} 10%, transparent)`,
            }}
          >
            {row.algorithm}
          </span>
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
            title="Editar zona"
          >
            <Pencil size={14} />
          </button>
          <button
            onClick={() => onDelete(row.id)}
            className="p-1.5 rounded-lg hover:opacity-70 transition-colors"
            style={{ color: 'var(--danger)' }}
            title="Eliminar zona"
          >
            <Trash2 size={14} />
          </button>
        </div>
      ),
    },
  ]

  return (
    <Table
      columns={columns}
      data={zones}
      loading={loading}
      emptyMessage="No hay zonas geográficas configuradas. Crea una para enrutar tráfico al caché zonal."
    />
  )
}

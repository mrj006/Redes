// src/components/ui/Table.jsx
import LoadingSpinner from './LoadingSpinner'
import EmptyState from './EmptyState'

export default function Table({ columns, data, loading, emptyMessage = 'No hay datos disponibles' }) {
  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <LoadingSpinner size="lg" />
      </div>
    )
  }

  if (!data || data.length === 0) {
    return <EmptyState message={emptyMessage} />
  }

  return (
    <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border-default)' }}>
      <table className="w-full text-sm">
        <thead>
          <tr style={{ background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border-default)' }}>
            {columns.map((col) => (
              <th
                key={col.key}
                className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row, i) => (
            <tr
              key={row.id || i}
              className="border-t transition-colors hover:opacity-90"
              style={{
                borderColor: 'var(--border-default)',
                background: i % 2 === 1 ? 'var(--bg-subtle)' : 'var(--bg-surface)',
              }}
            >
              {columns.map((col) => (
                <td key={col.key} className="px-4 py-3" style={{ color: 'var(--text-primary)' }}>
                  {col.render ? col.render(row) : row[col.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

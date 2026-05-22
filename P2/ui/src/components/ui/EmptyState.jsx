// src/components/ui/EmptyState.jsx
import { Inbox } from 'lucide-react'

export default function EmptyState({ message = 'No hay datos disponibles', action }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 gap-3">
      <div
        className="p-4 rounded-full"
        style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
      >
        <Inbox size={28} />
      </div>
      <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
        {message}
      </p>
      {action}
    </div>
  )
}

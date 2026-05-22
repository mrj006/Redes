// src/components/apikeys/ApiKeyCreateModal.jsx
import { useEffect } from 'react'
import { useState } from 'react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'

export default function ApiKeyCreateModal({ open, onClose, onSubmit, loading, domains = [] }) {
  const [selectedDomains, setSelectedDomains] = useState([])

  useEffect(() => {
    if (open) setSelectedDomains([])
  }, [open])

  const toggle = (id) => {
    setSelectedDomains((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]
    )
  }

  const handleSubmit = async () => {
    await onSubmit({ domain_ids: selectedDomains })
  }

  return (
    <Modal open={open} onClose={onClose} title="Crear API Key" size="sm">
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium mb-2" style={{ color: 'var(--text-secondary)' }}>
            Dominios autorizados
          </label>
          {domains.length === 0 ? (
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              No hay dominios registrados.
            </p>
          ) : (
            <div className="space-y-1 max-h-48 overflow-y-auto">
              {domains.map((d) => {
                const selected = selectedDomains.includes(d.domain_id)
                return (
                  <label
                    key={d.domain_id}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-colors"
                    style={{
                      background: selected
                        ? 'color-mix(in srgb, var(--brand-primary) 10%, transparent)'
                        : 'var(--bg-subtle)',
                      border: `1px solid ${selected ? 'var(--brand-primary)' : 'transparent'}`,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => toggle(d.domain_id)}
                      className="accent-blue-500"
                    />
                    <span className="text-sm font-mono" style={{ color: 'var(--text-primary)' }}>
                      {d.name}
                    </span>
                  </label>
                )
              })}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            Cancelar
          </Button>
          <Button onClick={handleSubmit} loading={loading}>
            {loading ? 'Creando...' : 'Crear API Key'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

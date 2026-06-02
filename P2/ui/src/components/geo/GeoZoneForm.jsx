// src/components/geo/GeoZoneForm.jsx
import Modal from '../ui/Modal'
import Input from '../ui/Input'
import Button from '../ui/Button'
import { useState, useEffect } from 'react'

const ALGORITHMS = ['LRU', 'LFU', 'FIFO', 'MRU', 'Random']

const empty = {
  country_code: '',
  country_name: '',
  cache_url: '',
  algorithm: 'LRU',
}

export default function GeoZoneForm({ open, onClose, onSubmit, loading, editData }) {
  const [form, setForm] = useState(empty)

  useEffect(() => {
    setForm(editData ? { ...empty, ...editData } : empty)
  }, [editData, open])

  const set = (field) => (e) => setForm((prev) => ({ ...prev, [field]: e.target.value }))

  const handleSubmit = (e) => {
    e.preventDefault()
    onSubmit(form)
  }

  const isEdit = !!editData

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Editar zona geográfica' : 'Nueva zona geográfica'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* País */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Código de país <span style={{ color: 'var(--danger)' }}>*</span>
            </label>
            <Input
              placeholder="CR"
              value={form.country_code}
              onChange={set('country_code')}
              maxLength={2}
              required
              disabled={isEdit}
              className="uppercase"
              style={{ textTransform: 'uppercase' }}
            />
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              ISO 3166-1 alpha-2 (2 letras)
            </p>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Nombre del país <span style={{ color: 'var(--danger)' }}>*</span>
            </label>
            <Input
              placeholder="Costa Rica"
              value={form.country_name}
              onChange={set('country_name')}
              required
            />
          </div>
        </div>

        {/* URL del caché */}
        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            URL del Zonal Cache <span style={{ color: 'var(--danger)' }}>*</span>
          </label>
          <Input
            placeholder="http://zonal-cache-1.default.svc.cluster.local:8080"
            value={form.cache_url}
            onChange={set('cache_url')}
            required
          />
          <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
            URL interna del pod en Kubernetes o dirección del caché zonal
          </p>
        </div>

        {/* Algoritmo de reemplazo */}
        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            Algoritmo de reemplazo por defecto
          </label>
          <select
            value={form.algorithm}
            onChange={set('algorithm')}
            className="w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2"
            style={{
              background: 'var(--bg-input)',
              borderColor: 'var(--border-default)',
              color: 'var(--text-primary)',
            }}
          >
            {ALGORITHMS.map((alg) => (
              <option key={alg} value={alg}>{alg}</option>
            ))}
          </select>
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={loading}>
            Cancelar
          </Button>
          <Button type="submit" loading={loading}>
            {isEdit ? 'Guardar cambios' : 'Crear zona'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

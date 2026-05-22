// src/components/urls/UrlForm.jsx
import { useEffect } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import Modal from '../ui/Modal'
import Input from '../ui/Input'
import Button from '../ui/Button'

const POLICIES = [
  { value: 'lru', label: 'LRU — Least Recently Used' },
  { value: 'lfu', label: 'LFU — Least Frequently Used' },
  { value: 'fifo', label: 'FIFO — First In, First Out' },
  { value: 'mru', label: 'MRU — Most Recently Used' },
  { value: 'random', label: 'Random — Aleatorio' },
]

const COMMON_EXTENSIONS = ['html', 'css', 'js', 'png', 'jpg', 'gif', 'svg', 'woff2']

const schema = z.object({
  pattern: z.string().min(1, 'El patrón es requerido'),
  ttl_secs: z
    .number({ invalid_type_error: 'Debe ser un número' })
    .min(0, 'El TTL no puede ser negativo'),
  policy: z.enum(['lru', 'lfu', 'fifo', 'mru', 'random'], {
    errorMap: () => ({ message: 'Selecciona una política válida' }),
  }),
  extensions: z.array(z.string()).min(1, 'Selecciona al menos una extensión'),
})

export default function UrlForm({ open, onClose, onSubmit, loading, editData }) {
  const isEdit = !!editData

  const {
    register,
    handleSubmit,
    reset,
    control,
    watch,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { policy: 'lru', extensions: [], ttl_secs: 3600, pattern: '' },
  })

  useEffect(() => {
    if (editData) {
      reset({
        pattern: editData.pattern || '',
        ttl_secs: editData.ttl_secs ?? 3600,
        policy: editData.policy || 'lru',
        extensions: editData.extensions || [],
      })
    } else {
      reset({ policy: 'lru', extensions: [], ttl_secs: 3600, pattern: '' })
    }
  }, [editData, reset, open])

  const selectedExts = watch('extensions') || []

  const toggleExt = (ext) => {
    const next = selectedExts.includes(ext)
      ? selectedExts.filter((e) => e !== ext)
      : [...selectedExts, ext]
    setValue('extensions', next, { shouldValidate: true })
  }

  const handleClose = () => {
    reset()
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={isEdit ? 'Editar regla de URL' : 'Nueva regla de URL'}
      size="md"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <Input
          label="Patrón de URL"
          placeholder="Ej: /images/* o *.dominio.com/api"
          error={errors.pattern?.message}
          {...register('pattern')}
        />

        <Input
          label="TTL (segundos)"
          type="number"
          placeholder="3600"
          error={errors.ttl_secs?.message}
          {...register('ttl_secs', { valueAsNumber: true })}
        />

        {/* Policy select */}
        <div>
          <label className="block text-sm font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            Política de reemplazo
          </label>
          <select
            className={`input-field ${errors.policy ? 'error' : ''}`}
            {...register('policy')}
          >
            {POLICIES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          {errors.policy && (
            <p className="mt-1 text-xs" style={{ color: 'var(--danger)' }}>
              {errors.policy.message}
            </p>
          )}
        </div>

        {/* Extensions checkboxes */}
        <div>
          <label className="block text-sm font-medium mb-2" style={{ color: 'var(--text-secondary)' }}>
            Tipos de archivo
          </label>
          <div className="flex flex-wrap gap-2">
            {COMMON_EXTENSIONS.map((ext) => {
              const active = selectedExts.includes(ext)
              return (
                <button
                  key={ext}
                  type="button"
                  onClick={() => toggleExt(ext)}
                  className="px-3 py-1 rounded-lg text-xs font-mono font-semibold border transition-all"
                  style={{
                    background: active
                      ? 'color-mix(in srgb, var(--brand-primary) 15%, transparent)'
                      : 'var(--bg-subtle)',
                    borderColor: active ? 'var(--brand-primary)' : 'var(--border-default)',
                    color: active ? 'var(--brand-primary)' : 'var(--text-secondary)',
                  }}
                >
                  .{ext}
                </button>
              )
            })}
          </div>
          {errors.extensions && (
            <p className="mt-1 text-xs" style={{ color: 'var(--danger)' }}>
              {errors.extensions.message}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={handleClose} disabled={loading}>
            Cancelar
          </Button>
          <Button type="submit" loading={loading}>
            {loading ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

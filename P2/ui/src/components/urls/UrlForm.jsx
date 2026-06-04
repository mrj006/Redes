// src/components/urls/UrlForm.jsx
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import Modal from '../ui/Modal'
import Input from '../ui/Input'
import Button from '../ui/Button'

const POLICIES = [
  { value: 'LRU', label: 'LRU — Least Recently Used' },
  { value: 'LFU', label: 'LFU — Least Frequently Used' },
  { value: 'FIFO', label: 'FIFO — First In, First Out' },
  { value: 'MRU', label: 'MRU — Most Recently Used' },
  { value: 'Random', label: 'Random — Aleatorio' },
]

const COMMON_EXTENSIONS = ['html', 'css', 'js', 'png', 'jpg', 'gif', 'svg', 'woff2']

const AUTH_OPTIONS = [
  { value: 'apikey', label: 'API Key (x-api-key)' },
  { value: 'user-pass', label: 'Usuario y contraseña' },
]

// El API persiste policy en mayúsculas (LRU/LFU/FIFO/MRU) o Random (Title-case)
// pero docs viejos pueden venir en minúscula. Esta función normaliza el valor
// al canónico esperado por el API/Zonal Cache.
function normalizePolicy(value) {
  if (!value) return 'LRU'
  const upper = String(value).toUpperCase()
  if (upper === 'RANDOM') return 'Random'
  return upper
}

const schema = z.object({
  pattern: z.string().min(1, 'El patrón es requerido'),
  ttl_secs: z
    .number({ invalid_type_error: 'Debe ser un número' })
    .min(0, 'El TTL no puede ser negativo'),
  policy: z.enum(['LRU', 'LFU', 'FIFO', 'MRU', 'Random'], {
    errorMap: () => ({ message: 'Selecciona una política válida' }),
  }),
  extensions: z.array(z.string()).min(1, 'Selecciona al menos una extensión'),
  max_size_mb: z
    .number({ invalid_type_error: 'Debe ser un número' })
    .min(1, 'El tamaño mínimo es 1 MB')
    .max(10240, 'El tamaño máximo es 10240 MB'),
  auth: z
    .array(z.enum(['apikey', 'user-pass']))
    .min(1, 'Selecciona al menos un método de autenticación'),
})

export default function UrlForm({ open, onClose, onSubmit, loading, editData }) {
  const isEdit = !!editData

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      policy: 'LRU',
      extensions: [],
      ttl_secs: 3600,
      pattern: '',
      max_size_mb: 100,
      auth: ['apikey'],
    },
  })

  useEffect(() => {
    if (editData) {
      reset({
        pattern: editData.pattern || '',
        ttl_secs: editData.ttl_secs ?? 3600,
        policy: normalizePolicy(editData.policy),
        extensions: editData.extensions || [],
        max_size_mb: editData.max_size_mb ?? 100,
        auth: editData.auth?.length ? editData.auth : ['apikey'],
      })
    } else {
      reset({
        policy: 'LRU',
        extensions: [],
        ttl_secs: 3600,
        pattern: '',
        max_size_mb: 100,
        auth: ['apikey'],
      })
    }
  }, [editData, reset, open])

  const selectedExts = watch('extensions') || []
  const selectedAuth = watch('auth') || []

  const toggleExt = (ext) => {
    const next = selectedExts.includes(ext)
      ? selectedExts.filter((e) => e !== ext)
      : [...selectedExts, ext]
    setValue('extensions', next, { shouldValidate: true })
  }

  const toggleAuth = (method) => {
    const next = selectedAuth.includes(method)
      ? selectedAuth.filter((m) => m !== method)
      : [...selectedAuth, method]
    setValue('auth', next, { shouldValidate: true })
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

        <div className="grid grid-cols-2 gap-3">
          <Input
            label="TTL (segundos)"
            type="number"
            placeholder="3600"
            error={errors.ttl_secs?.message}
            {...register('ttl_secs', { valueAsNumber: true })}
          />

          <Input
            label="Tamaño máximo de caché (MB)"
            type="number"
            placeholder="100"
            error={errors.max_size_mb?.message}
            {...register('max_size_mb', { valueAsNumber: true })}
          />
        </div>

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

        {/* Auth checkboxes */}
        <div>
          <label className="block text-sm font-medium mb-2" style={{ color: 'var(--text-secondary)' }}>
            Mecanismos de autenticación
          </label>
          <div className="flex flex-wrap gap-2">
            {AUTH_OPTIONS.map((opt) => {
              const active = selectedAuth.includes(opt.value)
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => toggleAuth(opt.value)}
                  className="px-3 py-1 rounded-lg text-xs font-semibold border transition-all"
                  style={{
                    background: active
                      ? 'color-mix(in srgb, var(--brand-primary) 15%, transparent)'
                      : 'var(--bg-subtle)',
                    borderColor: active ? 'var(--brand-primary)' : 'var(--border-default)',
                    color: active ? 'var(--brand-primary)' : 'var(--text-secondary)',
                  }}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
          {errors.auth && (
            <p className="mt-1 text-xs" style={{ color: 'var(--danger)' }}>
              {errors.auth.message}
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

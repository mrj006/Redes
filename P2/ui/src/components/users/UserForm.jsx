// src/components/users/UserForm.jsx
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Eye, EyeOff } from 'lucide-react'
import Modal from '../ui/Modal'
import Input from '../ui/Input'
import Button from '../ui/Button'

function buildSchema(isEdit) {
  return z.object({
    username: isEdit
      ? z.string().optional()
      : z.string().min(3, 'Mínimo 3 caracteres'),
    password: isEdit
      ? z.string().min(6, 'Mínimo 6 caracteres').optional().or(z.literal(''))
      : z.string().min(6, 'Mínimo 6 caracteres'),
    active: z.boolean().optional(),
    domain_ids: z.array(z.string()).optional(),
  })
}

export default function UserForm({ open, onClose, onSubmit, loading, editData, domains = [] }) {
  const isEdit = !!editData
  const [showPass, setShowPass] = useState(false)

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(buildSchema(isEdit)),
    defaultValues: { active: true, domain_ids: [] },
  })

  useEffect(() => {
    if (editData) {
      reset({
        username: editData.username,
        password: '',
        active: editData.active ?? true,
        domain_ids: editData.domain_ids || [],
      })
    } else {
      reset({ active: true, domain_ids: [], username: '', password: '' })
    }
  }, [editData, open, reset])

  const selectedDomains = watch('domain_ids') || []

  const toggleDomain = (id) => {
    const next = selectedDomains.includes(id)
      ? selectedDomains.filter((d) => d !== id)
      : [...selectedDomains, id]
    setValue('domain_ids', next)
  }

  const handleClose = () => { reset(); onClose() }

  const onValid = async (data) => {
    const payload = { ...data }
    if (isEdit && !payload.password) delete payload.password
    await onSubmit(payload)
  }

  return (
    <Modal open={open} onClose={handleClose} title={isEdit ? 'Editar usuario' : 'Nuevo usuario'} size="md">
      <form onSubmit={handleSubmit(onValid)} className="space-y-4">
        {!isEdit && (
          <Input
            label="Nombre de usuario"
            placeholder="usuario123"
            error={errors.username?.message}
            {...register('username')}
          />
        )}
        {isEdit && (
          <div>
            <label className="block text-sm font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Usuario
            </label>
            <p className="font-mono text-sm" style={{ color: 'var(--text-primary)' }}>
              {editData?.username}
            </p>
          </div>
        )}

        <Input
          label={isEdit ? 'Nueva contraseña (opcional)' : 'Contraseña'}
          type={showPass ? 'text' : 'password'}
          placeholder="••••••••"
          error={errors.password?.message}
          rightIcon={
            <button
              type="button"
              onClick={() => setShowPass((v) => !v)}
              style={{ color: 'var(--text-muted)' }}
            >
              {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          }
          {...register('password')}
        />

        {isEdit && (
          <div className="flex items-center gap-3">
            <label className="text-sm font-medium" style={{ color: 'var(--text-secondary)' }}>
              Estado
            </label>
            <label className="relative inline-flex items-center cursor-pointer">
              <input type="checkbox" className="sr-only peer" {...register('active')} />
              <div
                className="w-9 h-5 rounded-full peer transition-colors peer-checked:bg-blue-500"
                style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border-default)' }}
              />
              <div className="absolute left-0.5 top-0.5 bg-white w-4 h-4 rounded-full shadow peer-checked:translate-x-4 transition-transform" />
            </label>
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {watch('active') ? 'Activo' : 'Inactivo'}
            </span>
          </div>
        )}

        {/* Domain selection */}
        <div>
          <label className="block text-sm font-medium mb-2" style={{ color: 'var(--text-secondary)' }}>
            Dominios autorizados
          </label>
          {domains.length === 0 ? (
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              No hay dominios registrados aún.
            </p>
          ) : (
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {domains.map((d) => {
                const selected = selectedDomains.includes(d.domain_id)
                return (
                  <label
                    key={d.domain_id}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-colors"
                    style={{
                      background: selected ? 'color-mix(in srgb, var(--brand-primary) 10%, transparent)' : 'var(--bg-subtle)',
                      border: `1px solid ${selected ? 'var(--brand-primary)' : 'transparent'}`,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => toggleDomain(d.domain_id)}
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

// src/components/domains/DomainForm.jsx
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import Modal from '../ui/Modal'
import Input from '../ui/Input'
import Button from '../ui/Button'

// El tamaño máximo de caché es per-URL ahora (PDF: "Para cada URL, se deberá
// definir tamaño de caché"), no per-dominio. Por eso este form solo captura
// el nombre del dominio.
const schema = z.object({
  name: z.string().min(3, 'El nombre debe tener al menos 3 caracteres').regex(
    /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/,
    'Ingresa un dominio válido (ej: ejemplo.com)'
  ),
})

export default function DomainForm({ open, onClose, onSubmit, loading }) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schema) })

  const handleClose = () => {
    reset()
    onClose()
  }

  const onValid = async (data) => {
    await onSubmit(data)
    reset()
  }

  return (
    <Modal open={open} onClose={handleClose} title="Nuevo dominio" size="sm">
      <form onSubmit={handleSubmit(onValid)} className="space-y-4">
        <Input
          label="Nombre del dominio"
          placeholder="ejemplo.com"
          error={errors.name?.message}
          {...register('name')}
        />
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          El tamaño de caché y el mecanismo de autenticación se configuran
          luego al crear cada regla de URL del dominio.
        </p>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={handleClose} disabled={loading}>
            Cancelar
          </Button>
          <Button type="submit" loading={loading}>
            {loading ? 'Creando...' : 'Crear dominio'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

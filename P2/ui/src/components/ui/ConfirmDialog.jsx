// src/components/ui/ConfirmDialog.jsx
import Modal from './Modal'
import Button from './Button'

export default function ConfirmDialog({ open, onClose, onConfirm, title, description, loading }) {
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm">
      <p className="text-sm mb-6" style={{ color: 'var(--text-secondary)' }}>
        {description || 'Esta acción no se puede deshacer.'}
      </p>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={loading}>
          Cancelar
        </Button>
        <Button variant="danger" onClick={onConfirm} loading={loading}>
          {loading ? 'Eliminando...' : 'Eliminar'}
        </Button>
      </div>
    </Modal>
  )
}

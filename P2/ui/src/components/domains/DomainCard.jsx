// src/components/domains/DomainCard.jsx
import { useState } from 'react'
import { Copy, Check } from 'lucide-react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'

export default function DomainCreatedModal({ open, onClose, domain }) {
  const [copied, setCopied] = useState(false)

  if (!domain) return null

  const copy = () => {
    navigator.clipboard.writeText(domain.txt_record || '')
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <Modal open={open} onClose={onClose} title="✅ Dominio creado — Configura tu Registro TXT" size="md">
      <div className="space-y-4">
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Para verificar la propiedad de <strong>{domain.name}</strong>, agrega el siguiente
          registro TXT en tu proveedor DNS:
        </p>

        <div
          className="rounded-lg p-4 flex items-start gap-3"
          style={{
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-default)',
          }}
        >
          <code
            className="flex-1 text-sm break-all font-mono"
            style={{ color: 'var(--info)' }}
          >
            {domain.txt_record}
          </code>
          <button
            onClick={copy}
            className="shrink-0 p-1.5 rounded-md transition-colors hover:opacity-70 mt-0.5"
            style={{ color: copied ? 'var(--success)' : 'var(--text-muted)' }}
            title="Copiar"
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
          </button>
        </div>

        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          Los cambios DNS pueden tardar hasta 48 horas. Una vez propagados, usa el botón{' '}
          <strong>"Verificar"</strong> en la tabla de dominios.
        </p>

        <div className="flex justify-end">
          <Button onClick={onClose}>Entendido</Button>
        </div>
      </div>
    </Modal>
  )
}

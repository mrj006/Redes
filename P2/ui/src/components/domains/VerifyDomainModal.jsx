// src/components/domains/VerifyDomainModal.jsx
import { useState } from 'react'
import { Copy, Check, AlertTriangle } from 'lucide-react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'

export default function VerifyDomainModal({ open, onClose, domain, onVerify, loading }) {
  const [copied, setCopied] = useState(false)

  if (!domain) return null

  const copy = () => {
    navigator.clipboard.writeText(domain.txt_record || '')
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <Modal open={open} onClose={onClose} title={`Verificar propiedad de ${domain.name}`} size="md">
      <div className="space-y-4">
        {/* Steps */}
        <ol className="space-y-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
          <li className="flex gap-2">
            <span
              className="shrink-0 w-5 h-5 rounded-full text-xs flex items-center justify-center font-bold text-white"
              style={{ background: 'var(--brand-primary)' }}
            >
              1
            </span>
            Accede al panel DNS de tu proveedor de dominio.
          </li>
          <li className="flex gap-2">
            <span
              className="shrink-0 w-5 h-5 rounded-full text-xs flex items-center justify-center font-bold text-white"
              style={{ background: 'var(--brand-primary)' }}
            >
              2
            </span>
            Agrega el siguiente <strong>Registro TXT</strong> en tu zona DNS:
          </li>
        </ol>

        {/* TXT Record */}
        <div
          className="rounded-lg p-3 flex items-center gap-3"
          style={{
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-default)',
          }}
        >
          <code
            className="flex-1 text-xs break-all font-mono"
            style={{ color: 'var(--info)' }}
          >
            {domain.txt_record || 'No disponible'}
          </code>
          <button
            onClick={copy}
            className="shrink-0 p-1.5 rounded-md transition-colors hover:opacity-70"
            style={{ color: copied ? 'var(--success)' : 'var(--text-muted)' }}
            title="Copiar"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
          </button>
        </div>

        {/* Warning */}
        <div
          className="flex items-start gap-2 rounded-lg p-3 text-xs"
          style={{
            background: 'color-mix(in srgb, var(--warning) 10%, transparent)',
            color: 'var(--warning)',
            border: '1px solid color-mix(in srgb, var(--warning) 30%, transparent)',
          }}
        >
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          Los cambios DNS pueden tardar hasta 48 horas en propagarse.
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            Cancelar
          </Button>
          <Button onClick={onVerify} loading={loading}>
            {loading ? 'Verificando...' : 'Verificar ahora'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

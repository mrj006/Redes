// src/components/apikeys/ApiKeyRevealModal.jsx
import { useState } from 'react'
import { Copy, Check, ShieldCheck } from 'lucide-react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'

export default function ApiKeyRevealModal({ open, onClose, apiKey }) {
  const [copied, setCopied] = useState(false)

  if (!apiKey) return null

  const copy = () => {
    navigator.clipboard.writeText(apiKey.value || '')
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <Modal open={onClose} onClose={onClose} title="API Key creada exitosamente" size="md">
      <div className="space-y-4">
        {/* Success icon */}
        <div className="flex items-center gap-2" style={{ color: 'var(--success)' }}>
          <ShieldCheck size={20} />
          <span className="text-sm font-semibold">Tu nueva API Key está lista</span>
        </div>

        {/* Warning */}
        <div
          className="rounded-lg p-3 text-xs font-medium"
          style={{
            background: 'color-mix(in srgb, var(--warning) 12%, transparent)',
            color: 'var(--warning)',
            border: '1px solid color-mix(in srgb, var(--warning) 30%, transparent)',
          }}
        >
          ⚠️ Este valor no volverá a mostrarse. Una vez que cierres esta ventana, solo verás la vista previa.
        </div>

        {/* Key value */}
        <div>
          <label className="block text-xs font-semibold mb-2" style={{ color: 'var(--text-muted)' }}>
            Tu nueva API Key (guárdala ahora):
          </label>
          <div
            className="flex items-center gap-3 rounded-lg p-3"
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-default)',
            }}
          >
            <code
              className="flex-1 text-sm font-mono break-all select-all"
              style={{ color: 'var(--info)' }}
            >
              {apiKey.value}
            </code>
            <button
              onClick={copy}
              className="shrink-0 p-1.5 rounded-md transition-colors hover:opacity-70"
              style={{ color: copied ? 'var(--success)' : 'var(--text-muted)' }}
              title="Copiar"
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
            </button>
          </div>
        </div>

        <div className="flex justify-end">
          <Button onClick={onClose}>Entendido, ya la guardé</Button>
        </div>
      </div>
    </Modal>
  )
}

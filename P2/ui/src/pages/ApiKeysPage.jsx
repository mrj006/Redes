// src/pages/ApiKeysPage.jsx
import { useEffect, useState } from 'react'
import { Plus, Info } from 'lucide-react'
import { useApiKeys } from '../hooks/useApiKeys'
import { useDomains } from '../hooks/useDomains'
import Button from '../components/ui/Button'
import ApiKeyTable from '../components/apikeys/ApiKeyTable'
import ApiKeyCreateModal from '../components/apikeys/ApiKeyCreateModal'
import ApiKeyRevealModal from '../components/apikeys/ApiKeyRevealModal'

export default function ApiKeysPage() {
  const { keys, loading, fetchApiKeys, createApiKey, deleteApiKey } = useApiKeys()
  const { domains, fetchDomains } = useDomains()

  const [showCreate, setShowCreate] = useState(false)
  const [creating, setCreating] = useState(false)
  const [revealKey, setRevealKey] = useState(null)

  useEffect(() => {
    fetchApiKeys()
    fetchDomains()
  }, [fetchApiKeys, fetchDomains])

  const handleCreate = async (data) => {
    setCreating(true)
    try {
      const created = await createApiKey(data)
      setShowCreate(false)
      setRevealKey(created) // contains full .value — show reveal modal
    } catch {
      /* toast handled in hook */
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Security banner */}
      <div
        className="flex items-start gap-3 rounded-xl p-3 text-sm"
        style={{
          background: 'color-mix(in srgb, var(--info) 10%, transparent)',
          color: 'var(--info)',
          border: '1px solid color-mix(in srgb, var(--info) 25%, transparent)',
        }}
      >
        <Info size={16} className="shrink-0 mt-0.5" />
        <span>
          El valor completo de la API Key solo se muestra <strong>una vez</strong> al crearla.
          Guárdalo en un lugar seguro. No podrás recuperarlo después.
        </span>
      </div>

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
            API Keys
          </h2>
          <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {keys.length} key{keys.length !== 1 ? 's' : ''} registrada{keys.length !== 1 ? 's' : ''}
          </p>
        </div>
        <Button onClick={() => setShowCreate(true)}>
          <Plus size={16} /> Crear API Key
        </Button>
      </div>

      <ApiKeyTable
        keys={keys}
        loading={loading}
        domains={domains}
        onDelete={deleteApiKey}
      />

      <ApiKeyCreateModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onSubmit={handleCreate}
        loading={creating}
        domains={domains}
      />

      {/* Reveal modal — only appears after successful creation */}
      <ApiKeyRevealModal
        open={!!revealKey}
        onClose={() => setRevealKey(null)}
        apiKey={revealKey}
      />
    </div>
  )
}

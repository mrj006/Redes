// src/pages/DomainsPage.jsx
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Copy, Check, ExternalLink, ShieldCheck, Trash2 } from 'lucide-react'
import { useDomains } from '../hooks/useDomains'
import Button from '../components/ui/Button'
import Table from '../components/ui/Table'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import DomainForm from '../components/domains/DomainForm'
import VerifyDomainModal from '../components/domains/VerifyDomainModal'
import DomainCreatedModal from '../components/domains/DomainCard'

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <button
      onClick={copy}
      className="ml-1 p-1 rounded hover:opacity-70 transition-colors"
      style={{ color: copied ? 'var(--success)' : 'var(--text-muted)' }}
    >
      {copied ? <Check size={12} /> : <Copy size={12} />}
    </button>
  )
}

export default function DomainsPage() {
  const { domains, loading, fetchDomains, createDomain, deleteDomain, verifyDomain } = useDomains()

  const [showCreate, setShowCreate] = useState(false)
  const [creating, setCreating] = useState(false)
  const [createdDomain, setCreatedDomain] = useState(null)
  const [showCreated, setShowCreated] = useState(false)

  const [verifyTarget, setVerifyTarget] = useState(null)
  const [verifying, setVerifying] = useState(false)

  const [confirmId, setConfirmId] = useState(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => { fetchDomains() }, [fetchDomains])

  const handleCreate = async (data) => {
    setCreating(true)
    try {
      const created = await createDomain(data)
      setCreatedDomain(created)
      setShowCreate(false)
      setShowCreated(true)
    } finally {
      setCreating(false)
    }
  }

  const handleVerify = async () => {
    setVerifying(true)
    try {
      await verifyDomain(verifyTarget.domain_id)
      setVerifyTarget(null)
    } catch { /* toast handled in hook */ } finally {
      setVerifying(false)
    }
  }

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await deleteDomain(confirmId)
    } finally {
      setDeleting(false)
      setConfirmId(null)
    }
  }

  const columns = [
    {
      key: 'name',
      label: 'Nombre',
      render: (row) => (
        <span className="font-mono text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
          {row.name}
        </span>
      ),
    },
    {
      key: 'max_size_mb',
      label: 'Tamaño máx.',
      render: (row) => (
        <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          {row.max_size_mb} MB
        </span>
      ),
    },
    {
      key: 'verified',
      label: 'Estado',
      render: (row) =>
        row.verified ? (
          <span className="badge-success"><ShieldCheck size={11} />Verificado</span>
        ) : (
          <span className="badge-warning">Pendiente</span>
        ),
    },
    {
      key: 'txt_record',
      label: 'Registro TXT',
      render: (row) => (
        <div className="flex items-center max-w-xs">
          <code
            className="text-xs font-mono truncate"
            style={{ color: 'var(--info)', maxWidth: '200px' }}
            title={row.txt_record}
          >
            {row.txt_record}
          </code>
          {row.txt_record && <CopyButton text={row.txt_record} />}
        </div>
      ),
    },
    {
      key: 'actions',
      label: 'Acciones',
      render: (row) => (
        <div className="flex items-center gap-1 flex-wrap">
          <Link
            to={`/dominios/${row.domain_id}`}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border transition-colors hover:opacity-70"
            style={{
              color: 'var(--brand-primary)',
              borderColor: 'var(--brand-primary)',
              background: 'color-mix(in srgb, var(--brand-primary) 8%, transparent)',
            }}
          >
            <ExternalLink size={11} /> Ver URLs
          </Link>
          {!row.verified && (
            <button
              onClick={() => setVerifyTarget(row)}
              className="px-2 py-1 rounded-lg text-xs font-medium border transition-colors hover:opacity-70"
              style={{
                color: 'var(--warning)',
                borderColor: 'var(--warning)',
                background: 'color-mix(in srgb, var(--warning) 8%, transparent)',
              }}
            >
              Verificar
            </button>
          )}
          <button
            onClick={() => setConfirmId(row.domain_id)}
            className="p-1.5 rounded-lg hover:opacity-70 transition-colors"
            style={{ color: 'var(--danger)' }}
          >
            <Trash2 size={14} />
          </button>
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-5 max-w-6xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
            Dominios
          </h2>
          <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {domains.length} dominio{domains.length !== 1 ? 's' : ''} registrado{domains.length !== 1 ? 's' : ''}
          </p>
        </div>
        <Button onClick={() => setShowCreate(true)}>
          <Plus size={16} /> Nuevo dominio
        </Button>
      </div>

      <Table columns={columns} data={domains} loading={loading} emptyMessage="No hay dominios registrados. Crea uno para comenzar." />

      {/* Modals */}
      <DomainForm
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onSubmit={handleCreate}
        loading={creating}
      />

      <DomainCreatedModal
        open={showCreated}
        onClose={() => setShowCreated(false)}
        domain={createdDomain}
      />

      <VerifyDomainModal
        open={!!verifyTarget}
        onClose={() => setVerifyTarget(null)}
        domain={verifyTarget}
        onVerify={handleVerify}
        loading={verifying}
      />

      <ConfirmDialog
        open={!!confirmId}
        onClose={() => setConfirmId(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="¿Eliminar dominio?"
        description="Se eliminarán también todas las reglas de URL asociadas. Esta acción no se puede deshacer."
      />
    </div>
  )
}

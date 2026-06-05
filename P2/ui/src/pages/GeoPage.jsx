// src/pages/GeoPage.jsx
import { useEffect, useState } from 'react'
import { Plus, MapPin } from 'lucide-react'
import { useGeo } from '../hooks/useGeo'
import Button from '../components/ui/Button'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import GeoZoneTable from '../components/geo/GeoZoneTable'
import GeoZoneForm from '../components/geo/GeoZoneForm'

export default function GeoPage() {
  const { zones, loading, fetchZones, createZone, updateZone, deleteZone } = useGeo()

  const [showForm, setShowForm] = useState(false)
  const [editData, setEditData] = useState(null)
  const [saving, setSaving] = useState(false)

  const [confirmId, setConfirmId] = useState(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    fetchZones()
  }, [fetchZones])

  const openEdit = (zone) => {
    setEditData(zone)
    setShowForm(true)
  }

  const closeForm = () => {
    setShowForm(false)
    setEditData(null)
  }

  const handleSubmit = async (data) => {
    setSaving(true)
    try {
      if (editData) {
        await updateZone(editData.id, data)
      } else {
        await createZone(data)
      }
      closeForm()
    } catch {
      /* toast handled in hook */
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await deleteZone(confirmId)
    } finally {
      setDeleting(false)
      setConfirmId(null)
    }
  }

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
            Zonas Geográficas
          </h2>
          <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {zones.length} zona{zones.length !== 1 ? 's' : ''} configurada{zones.length !== 1 ? 's' : ''} · Enrutamiento país → Zonal Cache
          </p>
        </div>
        <Button onClick={() => setShowForm(true)}>
          <Plus size={16} /> Nueva zona
        </Button>
      </div>

      {/* Info banner */}
      <div
        className="flex items-start gap-3 rounded-xl p-4 text-sm"
        style={{
          background: 'color-mix(in srgb, var(--info) 8%, transparent)',
          border: '1px solid color-mix(in srgb, var(--info) 25%, transparent)',
          color: 'var(--text-secondary)',
        }}
      >
        <MapPin size={16} className="mt-0.5 shrink-0" style={{ color: 'var(--info)' }} />
        <p>
          Cada zona mapea un país a un <strong>Zonal Cache</strong> específico. El DNS Interceptor
          consulta estas reglas para enrutar las peticiones al caché más cercano según el origen
          geográfico de la IP del cliente.
        </p>
      </div>

      {/* Table */}
      <GeoZoneTable
        zones={zones}
        loading={loading}
        onEdit={openEdit}
        onDelete={(id) => setConfirmId(id)}
      />

      {/* Form modal */}
      <GeoZoneForm
        open={showForm}
        onClose={closeForm}
        onSubmit={handleSubmit}
        loading={saving}
        editData={editData}
      />

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!confirmId}
        onClose={() => setConfirmId(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="¿Eliminar zona geográfica?"
        description="El DNS Interceptor dejará de enrutar tráfico de este país al caché zonal asociado. Esta acción no se puede deshacer."
      />
    </div>
  )
}

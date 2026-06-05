// src/hooks/useGeo.js
import { useCallback, useState } from 'react'
import toast from 'react-hot-toast'
import geoService from '../services/geoService'

function getErrorMsg(err) {
  return (
    err?.response?.data?.errors?.[0]?.msg ||
    err?.response?.data?.error ||
    err?.response?.data?.message ||
    'Ha ocurrido un error inesperado'
  )
}

export function useGeo() {
  const [zones, setZones] = useState([])
  const [loading, setLoading] = useState(false)

  const fetchZones = useCallback(async () => {
    setLoading(true)
    try {
      const data = await geoService.getAll()
      setZones(data)
    } catch (err) {
      toast.error(getErrorMsg(err))
    } finally {
      setLoading(false)
    }
  }, [])

  const createZone = useCallback(async (payload) => {
    try {
      const created = await geoService.create(payload)
      setZones((prev) => [...prev, created])
      toast.success('Zona geográfica creada exitosamente')
      return created
    } catch (err) {
      toast.error(getErrorMsg(err))
      throw err
    }
  }, [])

  const updateZone = useCallback(async (id, payload) => {
    try {
      const updated = await geoService.update(id, payload)
      setZones((prev) => prev.map((z) => (z.id === id ? { ...z, ...updated } : z)))
      toast.success('Zona geográfica actualizada')
      return updated
    } catch (err) {
      toast.error(getErrorMsg(err))
      throw err
    }
  }, [])

  const deleteZone = useCallback(async (id) => {
    try {
      await geoService.delete(id)
      setZones((prev) => prev.filter((z) => z.id !== id))
      toast.success('Zona geográfica eliminada')
    } catch (err) {
      toast.error(getErrorMsg(err))
      throw err
    }
  }, [])

  return { zones, loading, fetchZones, createZone, updateZone, deleteZone }
}

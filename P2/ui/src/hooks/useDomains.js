// src/hooks/useDomains.js
import { useCallback, useState } from 'react'
import toast from 'react-hot-toast'
import domainService from '../services/domainService'

function getErrorMsg(err) {
  return (
    err?.response?.data?.errors?.[0]?.msg ||
    err?.response?.data?.error ||
    err?.response?.data?.message ||
    'Ha ocurrido un error inesperado'
  )
}

export function useDomains() {
  const [domains, setDomains] = useState([])
  const [loading, setLoading] = useState(false)

  const fetchDomains = useCallback(async () => {
    setLoading(true)
    try {
      const data = await domainService.getAll()
      setDomains(data)
    } catch (err) {
      toast.error(getErrorMsg(err))
    } finally {
      setLoading(false)
    }
  }, [])

  const createDomain = useCallback(async (payload) => {
    try {
      const created = await domainService.create(payload)
      setDomains((prev) => [...prev, created])
      toast.success('Dominio creado exitosamente')
      return created
    } catch (err) {
      toast.error(getErrorMsg(err))
      throw err
    }
  }, [])

  const updateDomain = useCallback(async (id, payload) => {
    try {
      const updated = await domainService.update(id, payload)
      setDomains((prev) => prev.map((d) => (d.domain_id === id ? { ...d, ...updated } : d)))
      toast.success('Dominio actualizado')
      return updated
    } catch (err) {
      toast.error(getErrorMsg(err))
      throw err
    }
  }, [])

  const deleteDomain = useCallback(async (id) => {
    try {
      await domainService.delete(id)
      setDomains((prev) => prev.filter((d) => d.domain_id !== id))
      toast.success('Dominio eliminado')
    } catch (err) {
      toast.error(getErrorMsg(err))
      throw err
    }
  }, [])

  const verifyDomain = useCallback(async (id) => {
    try {
      const result = await domainService.verify(id)
      setDomains((prev) =>
        prev.map((d) => (d.domain_id === id ? { ...d, verified: true } : d))
      )
      toast.success('¡Dominio verificado exitosamente!')
      return result
    } catch (err) {
      toast.error(
        err?.response?.data?.error ||
        'Registro TXT no encontrado. Intenta de nuevo en unos minutos.'
      )
      throw err
    }
  }, [])

  return { domains, loading, fetchDomains, createDomain, updateDomain, deleteDomain, verifyDomain }
}

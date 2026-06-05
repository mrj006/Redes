// src/hooks/useUrls.js
import { useCallback, useState } from 'react'
import toast from 'react-hot-toast'
import urlService from '../services/urlService'

function getErrorMsg(err) {
  return (
    err?.response?.data?.errors?.[0]?.msg ||
    err?.response?.data?.error ||
    err?.response?.data?.message ||
    'Ha ocurrido un error inesperado'
  )
}

export function useUrls(domainId) {
  const [urls, setUrls] = useState([])
  const [loading, setLoading] = useState(false)

  const fetchUrls = useCallback(async () => {
    if (!domainId) return
    setLoading(true)
    try {
      const data = await urlService.getAll(domainId)
      setUrls(data)
    } catch (err) {
      toast.error(getErrorMsg(err))
    } finally {
      setLoading(false)
    }
  }, [domainId])

  const createUrl = useCallback(async (payload) => {
    try {
      const created = await urlService.create(domainId, payload)
      setUrls((prev) => [...prev, created])
      toast.success('Regla de URL creada')
      return created
    } catch (err) {
      toast.error(getErrorMsg(err))
      throw err
    }
  }, [domainId])

  const updateUrl = useCallback(async (urlId, payload) => {
    try {
      const updated = await urlService.update(domainId, urlId, payload)
      setUrls((prev) => prev.map((u) => (u.url_id === urlId ? { ...u, ...updated } : u)))
      toast.success('Regla de URL actualizada')
      return updated
    } catch (err) {
      toast.error(getErrorMsg(err))
      throw err
    }
  }, [domainId])

  const deleteUrl = useCallback(async (urlId) => {
    try {
      await urlService.delete(domainId, urlId)
      setUrls((prev) => prev.filter((u) => u.url_id !== urlId))
      toast.success('Regla de URL eliminada')
    } catch (err) {
      toast.error(getErrorMsg(err))
      throw err
    }
  }, [domainId])

  return { urls, loading, fetchUrls, createUrl, updateUrl, deleteUrl }
}

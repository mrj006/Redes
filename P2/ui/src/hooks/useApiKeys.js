// src/hooks/useApiKeys.js
import { useCallback, useState } from 'react'
import toast from 'react-hot-toast'
import apikeyService from '../services/apikeyService'

function getErrorMsg(err) {
  return (
    err?.response?.data?.errors?.[0]?.msg ||
    err?.response?.data?.error ||
    err?.response?.data?.message ||
    'Ha ocurrido un error inesperado'
  )
}

export function useApiKeys() {
  const [keys, setKeys] = useState([])
  const [loading, setLoading] = useState(false)

  const fetchApiKeys = useCallback(async () => {
    setLoading(true)
    try {
      const data = await apikeyService.getAll()
      setKeys(data)
    } catch (err) {
      toast.error(getErrorMsg(err))
    } finally {
      setLoading(false)
    }
  }, [])

  // Returns the full created key (including value) so the reveal modal can show it
  const createApiKey = useCallback(async (payload) => {
    try {
      const created = await apikeyService.create(payload)
      // Add to list with preview only
      setKeys((prev) => [
        ...prev,
        {
          key_id: created.key_id,
          value_preview: created.value ? `${created.value.slice(0, 20)}...` : '—',
          active: created.active,
          domain_ids: created.domain_ids,
        },
      ])
      toast.success('API Key creada exitosamente')
      return created // contains full value
    } catch (err) {
      toast.error(getErrorMsg(err))
      throw err
    }
  }, [])

  const deleteApiKey = useCallback(async (keyId) => {
    try {
      await apikeyService.delete(keyId)
      setKeys((prev) => prev.filter((k) => k.key_id !== keyId))
      toast.success('API Key revocada')
    } catch (err) {
      toast.error(getErrorMsg(err))
      throw err
    }
  }, [])

  return { keys, loading, fetchApiKeys, createApiKey, deleteApiKey }
}

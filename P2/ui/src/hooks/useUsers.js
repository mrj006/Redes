// src/hooks/useUsers.js
import { useCallback, useState } from 'react'
import toast from 'react-hot-toast'
import userService from '../services/userService'

function getErrorMsg(err) {
  return (
    err?.response?.data?.errors?.[0]?.msg ||
    err?.response?.data?.error ||
    err?.response?.data?.message ||
    'Ha ocurrido un error inesperado'
  )
}

export function useUsers() {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(false)

  const fetchUsers = useCallback(async () => {
    setLoading(true)
    try {
      const data = await userService.getAll()
      setUsers(data)
    } catch (err) {
      toast.error(getErrorMsg(err))
    } finally {
      setLoading(false)
    }
  }, [])

  const createUser = useCallback(async (payload) => {
    try {
      const created = await userService.create(payload)
      setUsers((prev) => [...prev, created])
      toast.success('Usuario creado exitosamente')
      return created
    } catch (err) {
      toast.error(getErrorMsg(err))
      throw err
    }
  }, [])

  const updateUser = useCallback(async (username, payload) => {
    try {
      const updated = await userService.update(username, payload)
      setUsers((prev) =>
        prev.map((u) => (u.username === username ? { ...u, ...updated } : u))
      )
      toast.success('Usuario actualizado')
      return updated
    } catch (err) {
      toast.error(getErrorMsg(err))
      throw err
    }
  }, [])

  const deleteUser = useCallback(async (username) => {
    try {
      await userService.delete(username)
      setUsers((prev) => prev.filter((u) => u.username !== username))
      toast.success('Usuario eliminado')
    } catch (err) {
      toast.error(getErrorMsg(err))
      throw err
    }
  }, [])

  return { users, loading, fetchUsers, createUser, updateUser, deleteUser }
}

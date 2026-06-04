// src/pages/UsersPage.jsx
import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { useUsers } from '../hooks/useUsers'
import { useDomains } from '../hooks/useDomains'
import Button from '../components/ui/Button'
import UserTable from '../components/users/UserTable'
import UserForm from '../components/users/UserForm'

export default function UsersPage() {
  const { users, loading, fetchUsers, createUser, updateUser, deleteUser } = useUsers()
  const { domains, fetchDomains } = useDomains()
  const [showForm, setShowForm] = useState(false)
  const [editData, setEditData] = useState(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetchUsers()
    fetchDomains()
  }, [fetchUsers, fetchDomains])

  const openEdit = (user) => {
    setEditData(user)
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
        await updateUser(editData.username, data)
      } else {
        await createUser(data)
      }
      closeForm()
    } catch {
      /* toast handled in hook */
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
            Usuarios
          </h2>
          <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {users.length} usuario{users.length !== 1 ? 's' : ''} registrado{users.length !== 1 ? 's' : ''}
          </p>
        </div>
        <Button onClick={() => setShowForm(true)}>
          <Plus size={16} /> Nuevo usuario
        </Button>
      </div>

      <UserTable
        users={users}
        loading={loading}
        domains={domains}
        onEdit={openEdit}
        onDelete={deleteUser}
      />

      <UserForm
        open={showForm}
        onClose={closeForm}
        onSubmit={handleSubmit}
        loading={saving}
        editData={editData}
        domains={domains}
      />
    </div>
  )
}

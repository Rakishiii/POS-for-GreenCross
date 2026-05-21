'use client'

import { useRouter } from 'next/navigation'
import { getStoredUser } from '@/lib/session'

export default function DeleteButton({ id, onDelete }: { id: number; onDelete?: () => void }) {
  const router = useRouter()

  async function handleDelete() {
    if (!confirm('Are you sure you want to delete this medicine?')) {
      return
    }

    try {
      const user = getStoredUser()
      const res = await fetch(`/api/medicines/${id}`, {
        method: 'DELETE',
        headers: user
          ? {
              'x-actor-name': user.name,
              'x-actor-role': user.role,
            }
          : undefined,
      })

      if (res.ok) {
        if (onDelete) {
          onDelete()
        } else {
          router.refresh()
        }
      } else {
        alert('Failed to delete medicine')
      }
    } catch (error) {
      alert('Error deleting medicine')
    }
  }

  return (
    <button
      onClick={handleDelete}
      className="rounded-md px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 hover:text-red-800"
    >
      Delete
    </button>
  )
}

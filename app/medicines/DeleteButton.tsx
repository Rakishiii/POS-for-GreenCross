'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import ConfirmModal from '@/app/components/ConfirmModal'
import { buildActorHeaders } from '@/lib/client-auth'

export default function DeleteButton({
  id,
  medicineName,
  className = 'btn-danger px-2 py-1 text-xs',
  onDelete,
}: {
  id: number
  medicineName?: string
  className?: string
  onDelete?: () => void | Promise<void>
}) {
  const router = useRouter()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [deleteLoading, setDeleteLoading] = useState(false)

  const medicineLabel = medicineName?.trim() || 'this medicine'

  async function confirmDelete() {
    setDeleteLoading(true)
    try {
      const res = await fetch(`/api/medicines/${id}`, {
        method: 'DELETE',
        headers: buildActorHeaders(),
      })

      if (res.ok) {
        if (onDelete) {
          await onDelete()
        } else {
          router.refresh()
        }
      } else {
        const payload = await res.json().catch(() => null)
        alert(payload?.error || 'Failed to delete medicine')
      }
    } catch (error) {
      alert('Error deleting medicine')
    } finally {
      setDeleteLoading(false)
      setConfirmOpen(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setConfirmOpen(true)}
        className={className}
      >
        Delete
      </button>

      <ConfirmModal
        open={confirmOpen}
        title="Delete Medicine"
        message={`Delete ${medicineLabel}? This will remove it from inventory.`}
        confirmLabel="Delete medicine"
        cancelLabel="Keep medicine"
        tone="danger"
        loading={deleteLoading}
        onConfirm={confirmDelete}
        onClose={() => {
          if (!deleteLoading) {
            setConfirmOpen(false)
          }
        }}
      />
    </>
  )
}

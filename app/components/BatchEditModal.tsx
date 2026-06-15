"use client"

import { useEffect, useState } from 'react'
import { buildActorHeaders } from '@/lib/client-auth'

type BatchEditModalProps = {
  open: boolean
  batch: any | null
  onClose: () => void
  onSaved?: () => void | Promise<void>
  onDeleted?: () => void | Promise<void>
}

export default function BatchEditModal({
  open,
  batch,
  onClose,
  onSaved,
  onDeleted,
}: BatchEditModalProps) {
  const [batchNumber, setBatchNumber] = useState('')
  const [costPrice, setCostPrice] = useState('')
  const [sellingPrice, setSellingPrice] = useState('')
  const [resellerPrice, setResellerPrice] = useState('')
  const [wholesalerPrice, setWholesalerPrice] = useState('')
  const [quantityReceived, setQuantityReceived] = useState('')
  const [quantityRemaining, setQuantityRemaining] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!batch) return

    setBatchNumber(String(batch.batch_number ?? ''))
    setCostPrice(String(batch.cost_price ?? ''))
    setSellingPrice(String(batch.selling_price ?? ''))
    setResellerPrice(String(batch.reseller_price ?? ''))
    setWholesalerPrice(String(batch.wholesaler_price ?? ''))
    setQuantityReceived(String(batch.quantity_received ?? ''))
    setQuantityRemaining(String(batch.quantity_remaining ?? ''))
    setNotes(batch.notes ?? '')
    setExpiryDate(batch.expiry_date ? new Date(batch.expiry_date).toISOString().slice(0, 10) : '')
    setConfirmingDelete(false)
    setError(null)
  }, [batch])

  if (!open || !batch) return null

  const handleSave = async () => {
    setError(null)

    if (!batchNumber.trim()) {
      setError('Please enter a batch number.')
      return
    }

    if (!expiryDate) {
      setError('Please enter an expiry date.')
      return
    }

    const receivedQuantity = Number(quantityReceived)
    const remainingQuantity = Number(quantityRemaining)

    if (!Number.isInteger(receivedQuantity) || receivedQuantity < 1) {
      setError('Quantity received must be a whole number of at least 1.')
      return
    }

    if (!Number.isInteger(remainingQuantity) || remainingQuantity < 0) {
      setError('Quantity remaining must be a whole number of at least 0.')
      return
    }

    if (remainingQuantity > receivedQuantity) {
      setError('Quantity remaining cannot be greater than quantity received.')
      return
    }

    if (Number.isNaN(Number(costPrice)) || Number.isNaN(Number(sellingPrice))) {
      setError('Cost and selling price must be valid numbers.')
      return
    }

    if (resellerPrice !== '' && Number.isNaN(Number(resellerPrice))) {
      setError('Reseller price must be a valid number.')
      return
    }

    if (wholesalerPrice !== '' && Number.isNaN(Number(wholesalerPrice))) {
      setError('Wholesaler price must be a valid number.')
      return
    }

    setSaving(true)
    try {
      const res = await fetch(`/api/batches/${batch.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...buildActorHeaders(),
        },
        body: JSON.stringify({
          batch_number: batchNumber.trim(),
          cost_price: Number(costPrice),
          selling_price: Number(sellingPrice),
          reseller_price: resellerPrice === '' ? undefined : Number(resellerPrice),
          wholesaler_price: wholesalerPrice === '' ? undefined : Number(wholesalerPrice),
          quantity_received: receivedQuantity,
          quantity_remaining: remainingQuantity,
          expiry_date: expiryDate,
          notes: notes.trim() || null,
        }),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to update batch.')
      }

      await onSaved?.()
      onClose()
    } catch (err: any) {
      setError(err.message || 'Failed to save batch.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    setError(null)

    if (!confirmingDelete) {
      setConfirmingDelete(true)
      return
    }

    setDeleting(true)
    try {
      const res = await fetch(`/api/batches/${batch.id}`, {
        method: 'DELETE',
        headers: buildActorHeaders(),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to delete batch.')
      }

      await onDeleted?.()
      onClose()
    } catch (err: any) {
      setError(err.message || 'Failed to delete batch.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={saving || deleting ? undefined : onClose} />

      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">
              Batch record
            </p>
            <h3 className="mt-1 text-lg font-semibold text-slate-900">Edit Batch</h3>
            <p className="mt-1 text-sm text-slate-500">
              {batch.medicine?.medicine_name || 'Product'} stock received from this supplier.
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={saving || deleting}
            className="rounded-md bg-emerald-50 px-2 py-1 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
            aria-label="Close"
          >
            x
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="batch-number" className="block text-sm font-semibold text-slate-900">Batch Number</label>
            <input
              id="batch-number"
              name="batch_number"
              value={batchNumber}
              onChange={(e) => setBatchNumber(e.target.value)}
              className="input-field mt-1"
            />
          </div>

          <div>
            <label htmlFor="batch-expiry" className="block text-sm font-semibold text-slate-900">Expiry</label>
            <input
              id="batch-expiry"
              name="expiry_date"
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="input-field mt-1"
            />
          </div>

          <div>
            <label htmlFor="batch-quantity-received" className="block text-sm font-semibold text-slate-900">Quantity Received</label>
            <input
              id="batch-quantity-received"
              name="quantity_received"
              type="number"
              step="1"
              min="1"
              value={quantityReceived}
              onChange={(e) => setQuantityReceived(e.target.value)}
              className="input-field mt-1"
            />
          </div>

          <div>
            <label htmlFor="batch-quantity-remaining" className="block text-sm font-semibold text-slate-900">Quantity Remaining</label>
            <input
              id="batch-quantity-remaining"
              name="quantity_remaining"
              type="number"
              step="1"
              min="0"
              value={quantityRemaining}
              onChange={(e) => setQuantityRemaining(e.target.value)}
              className="input-field mt-1"
            />
          </div>

          <div>
            <label htmlFor="batch-cost-price" className="block text-sm font-semibold text-slate-900">Cost Price (per pc)</label>
            <input
              id="batch-cost-price"
              name="cost_price"
              type="number"
              step="0.01"
              min="0"
              value={costPrice}
              onChange={(e) => setCostPrice(e.target.value)}
              className="input-field mt-1"
            />
          </div>

          <div>
            <label htmlFor="batch-selling-price" className="block text-sm font-semibold text-slate-900">Selling Price (per pc)</label>
            <input
              id="batch-selling-price"
              name="selling_price"
              type="number"
              step="0.01"
              min="0"
              value={sellingPrice}
              onChange={(e) => setSellingPrice(e.target.value)}
              className="input-field mt-1"
            />
          </div>

          <div>
            <label htmlFor="batch-reseller-price" className="block text-sm font-semibold text-slate-900">Reseller Price (per pc)</label>
            <input
              id="batch-reseller-price"
              name="reseller_price"
              type="number"
              step="0.01"
              min="0"
              value={resellerPrice}
              onChange={(e) => setResellerPrice(e.target.value)}
              className="input-field mt-1"
            />
          </div>

          <div>
            <label htmlFor="batch-wholesaler-price" className="block text-sm font-semibold text-slate-900">Wholesaler Price (per pc)</label>
            <input
              id="batch-wholesaler-price"
              name="wholesaler_price"
              type="number"
              step="0.01"
              min="0"
              value={wholesalerPrice}
              onChange={(e) => setWholesalerPrice(e.target.value)}
              className="input-field mt-1"
            />
          </div>
        </div>

        <div className="mt-4">
          <label htmlFor="batch-notes" className="block text-sm font-semibold text-slate-900">Notes</label>
          <textarea
            id="batch-notes"
            name="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            className="input-field mt-1"
          />
        </div>

        {confirmingDelete && (
          <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3 py-3">
            <p className="text-sm font-semibold text-red-800">Delete this batch?</p>
            <p className="mt-1 text-sm text-red-700">
              This removes batch {batch.batch_number} from active stock and recalculates the product stock.
            </p>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row">
            <button onClick={handleSave} className="btn-primary" disabled={saving || deleting}>
              {saving ? 'Saving...' : 'Save changes'}
            </button>
            <button onClick={onClose} className="btn-secondary" disabled={saving || deleting}>
              Cancel
            </button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            {confirmingDelete && (
              <button onClick={() => setConfirmingDelete(false)} className="btn-secondary" disabled={deleting}>
                Keep batch
              </button>
            )}
            <button onClick={handleDelete} className="btn-danger" disabled={saving || deleting}>
              {deleting ? 'Deleting...' : confirmingDelete ? 'Delete batch' : 'Delete'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

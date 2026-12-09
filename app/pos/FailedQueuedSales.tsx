"use client"

import { useEffect, useState } from 'react'
import { formatCurrency, formatDateTime } from '@/lib/format'
import ConfirmModal from '@/app/components/ConfirmModal'
import { discardQueuedSale, getFailedSales, getQueuedSales, removeFailedSale, type SavedSale } from '@/lib/offline-pos'

type Props = {
  open: boolean
  onClose: () => void
  onSynced?: () => void
  currentUserId?: number | null
  /** Only an Admin may delete a saved sale; each delete is written to the audit log first. */
  canDelete: boolean
  medicineNames: Map<number, string>
}

/** Every sale saved on this device: waiting to send, held for another user, or refused by the server. */
export default function FailedQueuedSales({ open, onClose, onSynced, currentUserId, canDelete, medicineNames }: Props) {
  const [waiting, setWaiting] = useState<SavedSale[]>([])
  const [failed, setFailed] = useState<SavedSale[]>([])
  const [workingId, setWorkingId] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [pendingDelete, setPendingDelete] = useState<{ entry: SavedSale; waitingSale: boolean } | null>(null)

  useEffect(() => {
    if (!open) return
    setMessage('')
    void (async () => {
      setWaiting(await getQueuedSales().catch(() => []))
      setFailed(((await getFailedSales().catch(() => [])) || []) as SavedSale[])
    })()
  }, [open])

  if (!open) return null

  const waitingReason = (sale: SavedSale) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return 'Waiting for connection'
    if (sale.payload.user_id && currentUserId && sale.payload.user_id !== currentUserId) {
      return `Waiting for ${sale.payload.pharmacist_name || 'the staff who made it'} to log in on this device`
    }
    return 'Waiting to send'
  }

  async function retry(entry: SavedSale) {
    setWorkingId(entry.id)
    setMessage('')
    try {
      const body = { ...entry.payload, client_id: entry.id, sold_at: new Date(entry.createdAt).toISOString() }
      const res = await fetch('/api/sales', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        setMessage(`Still not sent: ${data?.error || res.statusText}`)
        return
      }
      await removeFailedSale(entry.id)
      setFailed((prev) => prev.filter((p) => p.id !== entry.id))
      onSynced?.()
    } catch {
      setMessage('No connection to the server. Try again when it is back.')
    } finally {
      setWorkingId(null)
    }
  }

  async function removeEntry(entry: SavedSale, waitingSale: boolean) {
    setWorkingId(entry.id)
    setMessage('')
    try {
      // Log it on the server first; without a connection nothing is deleted.
      const res = await fetch('/api/sales/discard-offline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: entry.id,
          made_at: new Date(entry.createdAt).toISOString(),
          reason: waitingSale ? waitingReason(entry) : entry.reason,
          sale: entry.payload,
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        setMessage(`Not deleted: ${data?.error || res.statusText}`)
        return
      }
      if (waitingSale) {
        await discardQueuedSale(entry.id)
        setWaiting((prev) => prev.filter((p) => p.id !== entry.id))
      } else {
        await removeFailedSale(entry.id)
        setFailed((prev) => prev.filter((p) => p.id !== entry.id))
      }
      onSynced?.()
    } catch {
      setMessage('Not deleted: no connection to the server. Deleting needs the connection so it can be logged.')
    } finally {
      setWorkingId(null)
    }
  }

  const details = (sale: SavedSale) => (
    <>
      <p className="text-sm font-semibold text-slate-900">
        {formatDateTime(new Date(sale.createdAt))} · {formatCurrency(sale.payload.final_amount)} {sale.payload.payment_method}
      </p>
      <p className="text-xs text-slate-600">Staff: {sale.payload.pharmacist_name || 'Unknown'}</p>
      <p className="mt-1 text-xs text-slate-700">
        {(sale.payload.items || []).map((it) => `${medicineNames.get(it.medicine_id) ?? `Product #${it.medicine_id}`} ×${it.quantity}`).join(', ')}
      </p>
    </>
  )

  const total = waiting.length + failed.length
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="saved-sales-title" className="relative z-10 w-full max-w-2xl border bg-white p-6">
        <div className="flex items-center justify-between">
          <h3 id="saved-sales-title" className="text-lg font-semibold">Saved sales on this device</h3>
          <button onClick={onClose} className="text-sm text-slate-500">Close</button>
        </div>

        {message && <p className="mt-3 text-sm font-semibold text-rose-700" role="alert">{message}</p>}

        <div className="mt-4 max-h-[60vh] space-y-3 overflow-auto">
          {total === 0 && <p className="text-sm text-slate-600">No saved sales. Everything has been sent.</p>}
          {waiting.map((sale) => (
            <div key={sale.id} className="flex items-start justify-between gap-3 rounded-md border p-3">
              <div className="flex-1">
                {details(sale)}
                <p className="mt-1 text-xs font-semibold text-amber-800">{waitingReason(sale)}</p>
              </div>
              {canDelete && (
                <button disabled={workingId === sale.id} onClick={() => setPendingDelete({ entry: sale, waitingSale: true })} className="btn-secondary">Delete</button>
              )}
            </div>
          ))}
          {failed.map((sale) => (
            <div key={sale.id} className="flex items-start justify-between gap-3 rounded-md border border-rose-200 p-3">
              <div className="flex-1">
                {details(sale)}
                <p className="mt-1 text-xs font-semibold text-rose-700">Not accepted: {sale.reason ?? 'Unknown reason'}</p>
              </div>
              <div className="flex flex-col gap-2">
                <button disabled={workingId === sale.id} onClick={() => retry(sale)} className="btn-primary">{workingId === sale.id ? 'Sending...' : 'Retry'}</button>
                {canDelete && (
                  <button disabled={workingId === sale.id} onClick={() => setPendingDelete({ entry: sale, waitingSale: false })} className="btn-secondary">Delete</button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
      <ConfirmModal
        open={pendingDelete !== null}
        title="Delete saved sale"
        message="Delete this saved sale? It was never sent, so it will not appear in Sales history. This is logged in the audit log."
        cancelLabel="Keep sale"
        confirmLabel="Delete sale"
        tone="danger"
        onClose={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return
          setPendingDelete(null)
          void removeEntry(pendingDelete.entry, pendingDelete.waitingSale)
        }}
      />
    </div>
  )
}

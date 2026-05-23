"use client"

import { useEffect, useState } from 'react'
import { getFailedSales, removeFailedSale } from '@/lib/offline-pos'

type FailedEntry = {
  id: string
  payload: any
  createdAt: number
  failedAt?: number
  reason?: string
}

export default function FailedQueuedSales({ open, onClose, onSynced }: { open: boolean; onClose: () => void; onSynced?: () => void }) {
  const [items, setItems] = useState<FailedEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [workingId, setWorkingId] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    void (async () => {
      const list = await getFailedSales()
      setItems(list || [])
    })()
  }, [open])

  if (!open) return null

  async function retry(entry: FailedEntry) {
    setWorkingId(entry.id)
    try {
      const body = { ...entry.payload, client_id: entry.id }
      const res = await fetch('/api/sales', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (!res.ok) {
        const text = await res.text().catch(() => '')
        alert('Retry failed: ' + (text || res.statusText))
        return
      }
      await removeFailedSale(entry.id)
      setItems((prev) => prev.filter((p) => p.id !== entry.id))
      onSynced?.()
    } catch (e) {
      alert('Network error while retrying')
    } finally {
      setWorkingId(null)
    }
  }

  async function removeEntry(entry: FailedEntry) {
    setLoading(true)
    try {
      await removeFailedSale(entry.id)
      setItems((prev) => prev.filter((p) => p.id !== entry.id))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl rounded-2xl border bg-white p-6">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold">Failed Queued Sales</h3>
          <button onClick={onClose} className="text-sm text-slate-500">Close</button>
        </div>

        <div className="mt-4">
          {items.length === 0 ? (
            <p className="text-sm text-slate-600">No failed queued sales.</p>
          ) : (
            <ul className="space-y-3 max-h-72 overflow-auto">
              {items.map((e) => (
                <li key={e.id} className="flex items-start justify-between gap-3 rounded-md border p-3">
                  <div className="flex-1">
                    <div className="text-sm font-medium">ID: {e.id}</div>
                    <div className="text-xs text-slate-600">Created: {new Date(e.createdAt).toLocaleString()}</div>
                    <div className="text-xs text-rose-600">Reason: {e.reason ?? 'Validation error'}</div>
                    <div className="mt-2 text-xs text-slate-700">{(e.payload?.items || []).map((it: any) => `${it.medicine_id} x${it.quantity}`).join(', ')}</div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <button disabled={workingId === e.id} onClick={() => retry(e)} className="btn-primary">{workingId === e.id ? 'Retrying...' : 'Retry'}</button>
                    <button disabled={loading} onClick={() => removeEntry(e)} className="btn-secondary">Delete</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getStoredUser, type SessionUser } from '@/lib/session'
import PrintReportLink from '@/app/components/PrintReportLink'
import { productLabel } from '@/lib/product-label'
import { formatExpiry, isNoExpiry } from '@/lib/format'

type Batch = {
  id: number
  medicine_id: number
  batch_number: string
  expiry_date: string
  cost_price: number
  wholesaler_price: number
  reseller_price: number
  selling_price: number
  quantity_received: number
  quantity_remaining: number
  is_active: boolean
  supplier?: {
    supplier_name: string
  } | null
}

type Medicine = {
  id: number
  medicine_name: string
  generic_name: string | null
  strength?: string | null
  dosage_form?: string | null
  product_type: string
  quantity_in_stock: number
  batches?: Batch[]
}

type StockAdjustment = {
  id: number
  medicine_id: number
  batch_id: number
  medicine_name: string
  batch_number: string
  adjustment_type: string
  reason: string
  notes: string | null
  old_batch_quantity: number
  new_batch_quantity: number
  quantity_change: number
  old_medicine_stock: number
  new_medicine_stock: number
  user_name: string | null
  created_at: string
}

const reasonOptions = [
  'Physical count',
  'Damaged stock',
  'Expired or removed',
  'Lost or missing',
  'Supplier correction',
  'Return or restock',
  'Other',
]

function formatDelta(value: number) {
  if (value > 0) return `+${value}`
  return String(value)
}

function canManageStock(user: SessionUser | null) {
  return user?.role === 'Manager' || user?.role === 'Admin'
}

export default function StockAdjustmentsPage() {
  const router = useRouter()
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null)
  const [medicines, setMedicines] = useState<Medicine[]>([])
  const [adjustments, setAdjustments] = useState<StockAdjustment[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [selectedMedicineId, setSelectedMedicineId] = useState('')
  const [selectedBatchId, setSelectedBatchId] = useState('')
  const [adjustmentType, setAdjustmentType] = useState<'SET_COUNT' | 'ADJUST'>('SET_COUNT')
  const [newBatchQuantity, setNewBatchQuantity] = useState('')
  const [quantityChange, setQuantityChange] = useState('')
  const [reason, setReason] = useState(reasonOptions[0])
  const [notes, setNotes] = useState('')
  const [message, setMessage] = useState('')
  const [messageTone, setMessageTone] = useState<'success' | 'error'>('success')
  // The message sits at the top of the page, far from the Save button: bring it into view.
  useEffect(() => {
    if (message) document.getElementById('adjustment-message')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [message])

  useEffect(() => {
    const user = getStoredUser()
    setCurrentUser(user)

    if (!canManageStock(user)) {
      router.replace('/dashboard')
      return
    }

    void loadPageData()
  }, [router])

  async function loadPageData(options: { keepMessage?: boolean } = {}) {
    setLoading(true)
    if (!options.keepMessage) setMessage('')
    try {
      const [medicinesResponse, adjustmentsResponse] = await Promise.all([
        fetch('/api/medicines?includeEmptyBatches=1', { cache: 'no-store' }),
        fetch('/api/stock-adjustments', {
          cache: 'no-store',
        }),
      ])

      const medicinesData = await medicinesResponse.json()
      const adjustmentsData = await adjustmentsResponse.json()

      if (!medicinesResponse.ok) throw new Error(medicinesData.error || 'Failed to load medicines')
      if (!adjustmentsResponse.ok) throw new Error(adjustmentsData.error || 'Failed to load stock adjustments')

      const activeMedicines: Medicine[] = Array.isArray(medicinesData) ? medicinesData : []
      setMedicines(activeMedicines)
      setAdjustments(Array.isArray(adjustmentsData) ? adjustmentsData : [])

      const nextMedicine = selectedMedicineId
        ? activeMedicines.find((medicine: Medicine) => String(medicine.id) === selectedMedicineId)
        : activeMedicines.find((medicine: Medicine) =>
            (medicine.batches ?? []).some((batch) => batch.is_active !== false)
          )

      if (nextMedicine) {
        const nextBatch =
          (nextMedicine.batches ?? []).find((batch) => String(batch.id) === selectedBatchId) ??
          (nextMedicine.batches ?? []).find((batch) => batch.is_active !== false) ?? nextMedicine.batches?.[0]

        setSelectedMedicineId(String(nextMedicine.id))
        setSelectedBatchId(nextBatch ? String(nextBatch.id) : '')
        setNewBatchQuantity(nextBatch ? String(nextBatch.quantity_remaining) : '')
      }
    } catch (error) {
      setMessageTone('error')
      setMessage(error instanceof Error ? error.message : 'Failed to load stock adjustment data')
    } finally {
      setLoading(false)
    }
  }

  function selectMedicine(medicine: Medicine) {
    setSelectedMedicineId(String(medicine.id))
    const firstBatch = (medicine.batches ?? []).find((batch) => batch.is_active !== false) ?? medicine.batches?.[0]
    setSelectedBatchId(firstBatch ? String(firstBatch.id) : '')
    setNewBatchQuantity(firstBatch ? String(firstBatch.quantity_remaining) : '')
    setQuantityChange('')
  }

  const selectedMedicine = useMemo(
    () => medicines.find((medicine) => String(medicine.id) === selectedMedicineId) ?? null,
    [medicines, selectedMedicineId]
  )

  const activeBatches = useMemo(
    () => selectedMedicine?.batches ?? [],
    [selectedMedicine]
  )

  const selectedBatch = useMemo(
    () => activeBatches.find((batch) => String(batch.id) === selectedBatchId) ?? null,
    [activeBatches, selectedBatchId]
  )

  const previewNewBatchQuantity = useMemo(() => {
    if (!selectedBatch) return null

    if (adjustmentType === 'ADJUST') {
      const change = Number(quantityChange)
      return Number.isFinite(change) ? selectedBatch.quantity_remaining + change : null
    }

    const counted = Number(newBatchQuantity)
    return Number.isFinite(counted) ? counted : null
  }, [adjustmentType, newBatchQuantity, quantityChange, selectedBatch])

  const previewMedicineStock = useMemo(() => {
    if (!selectedMedicine || !selectedBatch || previewNewBatchQuantity === null) return null
    return selectedMedicine.quantity_in_stock + (previewNewBatchQuantity - selectedBatch.quantity_remaining)
  }, [previewNewBatchQuantity, selectedBatch, selectedMedicine])

  async function saveAdjustment() {
    if (!canManageStock(currentUser)) {
      setMessageTone('error')
      setMessage('Manager or Admin access required.')
      return
    }

    if (!selectedMedicine || !selectedBatch) {
      setMessageTone('error')
      setMessage('Select a medicine with an active batch.')
      return
    }

    if (!reason.trim()) {
      setMessageTone('error')
      setMessage('Reason is required.')
      return
    }

    setSaving(true)
    setMessage('')

    try {
      const response = await fetch('/api/stock-adjustments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          medicine_id: selectedMedicine.id,
          batch_id: selectedBatch.id,
          adjustment_type: adjustmentType,
          new_batch_quantity: adjustmentType === 'SET_COUNT' ? newBatchQuantity : undefined,
          quantity_change: adjustmentType === 'ADJUST' ? quantityChange : undefined,
          reason,
          notes,
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to save stock adjustment')

      setMessageTone('success')
      setMessage('Stock adjustment saved.')
      setNotes('')
      setQuantityChange('')
      await loadPageData({ keepMessage: true })
    } catch (error) {
      setMessageTone('error')
      setMessage(error instanceof Error ? error.message : 'Failed to save stock adjustment')
    } finally {
      setSaving(false)
    }
  }

  if (!currentUser || !canManageStock(currentUser)) return null

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1>Stock adjustment</h1>
          <p className="mt-1 text-slate-600">Correct a batch when the shelf count differs from the system, or remove damaged or expired stock.</p>
        </div>
        <PrintReportLink href="/print/stock-adjustments" label="Print adjustments" />
      </div>

      {message && (
        <div
          id="adjustment-message"
          role="status"
          className={`rounded-lg border px-4 py-3 text-sm font-medium ${
 messageTone === 'success'
 ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
 : 'border-red-200 bg-red-50 text-red-700'
 }`}
        >
          {message}
        </div>
      )}

      {loading ? (
        <div className="card p-8 text-center text-sm text-slate-500">Loading stock adjustment data...</div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
          <div className="card p-4">
            <div className="grid gap-4 lg:grid-cols-2">
              <label className="block text-sm font-semibold text-slate-800 lg:col-span-2">
                Medicine
                <select
                  value={selectedMedicineId}
                  onChange={(event) => {
                    const medicine = medicines.find((item) => String(item.id) === event.target.value)
                    if (medicine) selectMedicine(medicine)
                  }}
                  className="input-field mt-1"
                >
                  <option value="">Select medicine</option>
                  {medicines.map((medicine) => (
                    <option key={medicine.id} value={medicine.id}>
                      {productLabel(medicine)} | Stock {medicine.quantity_in_stock}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-semibold text-slate-800 lg:col-span-2">
                Batch
                <select
                  value={selectedBatchId}
                  onChange={(event) => {
                    const batch = activeBatches.find((item) => String(item.id) === event.target.value)
                    setSelectedBatchId(event.target.value)
                    setNewBatchQuantity(batch ? String(batch.quantity_remaining) : '')
                    setQuantityChange('')
                  }}
                  className="input-field mt-1"
                  disabled={!selectedMedicine || activeBatches.length === 0}
                >
                  <option value="">Select batch</option>
                  {activeBatches.map((batch) => (
                    <option key={batch.id} value={batch.id}>
                      Batch #{batch.batch_number} | Qty {batch.quantity_remaining}/{batch.quantity_received} | {isNoExpiry(batch.expiry_date) ? 'No expiry' : `Exp ${formatExpiry(batch.expiry_date)}`}{batch.is_active === false ? ' | Empty (closed)' : ''}
                    </option>
                  ))}
                </select>
              </label>

              {selectedMedicine && activeBatches.length === 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800 lg:col-span-2">
                  No batches for this medicine.
                </div>
              )}

              <label className="block text-sm font-semibold text-slate-800">
                Adjustment type
                <select
                  value={adjustmentType}
                  onChange={(event) => {
                    setAdjustmentType(event.target.value as 'SET_COUNT' | 'ADJUST')
                    setQuantityChange('')
                    setNewBatchQuantity(selectedBatch ? String(selectedBatch.quantity_remaining) : '')
                  }}
                  className="input-field mt-1"
                >
                  <option value="SET_COUNT">Set counted quantity</option>
                  <option value="ADJUST">Add or remove quantity</option>
                </select>
              </label>

              {adjustmentType === 'SET_COUNT' ? (
                <label className="block text-sm font-semibold text-slate-800">
                  Counted quantity
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={newBatchQuantity}
                    onChange={(event) => setNewBatchQuantity(event.target.value)}
                    className="input-field mt-1"
                  />
                </label>
              ) : (
                <label className="block text-sm font-semibold text-slate-800">
                  Quantity change
                  <input
                    type="number"
                    step="1"
                    value={quantityChange}
                    onChange={(event) => setQuantityChange(event.target.value)}
                    className="input-field mt-1"
                    placeholder="-5 or 5"
                  />
                </label>
              )}

              <label className="block text-sm font-semibold text-slate-800 lg:col-span-2">
                Reason
                <select value={reason} onChange={(event) => setReason(event.target.value)} className="input-field mt-1">
                  {reasonOptions.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-semibold text-slate-800 lg:col-span-2">
                Notes
                <textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  rows={3}
                  className="input-field mt-1"
                  placeholder="Optional details"
                />
              </label>
            </div>

            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <p className="text-xs font-semibold text-slate-500">Batch count</p>
                  <p className="mt-1 font-semibold text-slate-900">
                    {selectedBatch ? `${selectedBatch.quantity_remaining} -> ${previewNewBatchQuantity ?? '-'}` : '-'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-500">Product stock</p>
                  <p className="mt-1 font-semibold text-slate-900">
                    {selectedMedicine ? `${selectedMedicine.quantity_in_stock} -> ${previewMedicineStock ?? '-'}` : '-'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-500">Received limit</p>
                  <p className="mt-1 font-semibold text-slate-900">{selectedBatch?.quantity_received ?? '-'}</p>
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
              <button
                type="button"
                onClick={() => selectedMedicine && selectMedicine(selectedMedicine)}
                disabled={saving || !selectedMedicine}
                className="btn-secondary"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={saveAdjustment}
                disabled={saving || !selectedBatch}
                className="btn-primary"
              >
                {saving ? 'Saving...' : 'Save adjustment'}
              </button>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="border-b border-slate-200 px-4 py-3">
              <h2 className="text-base font-semibold text-slate-900">Recent adjustments</h2>
            </div>
            <div className="max-h-[620px] overflow-y-auto">
              {adjustments.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-slate-500">No stock adjustments yet.</div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {adjustments.map((adjustment) => (
                    <div key={adjustment.id} className="px-4 py-3 text-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold text-slate-900">{adjustment.medicine_name}</p>
                          <p className="text-xs text-slate-500">Batch #{adjustment.batch_number}</p>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
 adjustment.quantity_change > 0
 ? 'bg-emerald-100 text-emerald-700'
 : 'bg-red-100 text-red-700'
 }`}
                        >
                          {formatDelta(adjustment.quantity_change)}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-slate-600">
                        <div>Batch: {adjustment.old_batch_quantity} -&gt; {adjustment.new_batch_quantity}</div>
                        <div>Stock: {adjustment.old_medicine_stock} -&gt; {adjustment.new_medicine_stock}</div>
                        <div className="col-span-2">Reason: {adjustment.reason}</div>
                        <div className="col-span-2 text-slate-500">
                          {new Date(adjustment.created_at).toLocaleString('en-PH')} by {adjustment.user_name || 'Unknown'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

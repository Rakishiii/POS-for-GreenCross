'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { buildActorHeaders } from '@/lib/client-auth'
import { getStoredUser } from '@/lib/session'
import ErrorModal from '@/app/components/ErrorModal'
import ConfirmModal from '@/app/components/ConfirmModal'

type NearExpiryBatch = {
  id: number
  batch_number: string
  expiry_date: string
  quantity_remaining: number
  medicine: {
    id: number
    medicine_name: string
    selling_price: number
    wholesaler_price: number
    reseller_price: number
    cost_price: number
    quantity_in_stock: number
  }
  supplier: {
    id: number
    supplier_name: string
  } | null
}

type PromotionTarget = {
  id: number
  batch_id: number
  batch: NearExpiryBatch
}

type Promotion = {
  id: number
  name: string
  type: 'percent' | 'fixed' | 'bogo'
  value: number | null
  rule: { expiryWithinDays?: number; buyQuantity?: number; getQuantity?: number } | null
  start_date: string | null
  end_date: string | null
  active: boolean
  active_now: boolean
  targets: PromotionTarget[]
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value)
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export default function PromotionsPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [promotions, setPromotions] = useState<Promotion[]>([])
  const [nearExpiry, setNearExpiry] = useState<NearExpiryBatch[]>([])
  const [selectedBatchIds, setSelectedBatchIds] = useState<number[]>([])
  const [detaching, setDetaching] = useState<{ promotionId: number; batchId: number } | null>(null)
  const [deletingPromotionId, setDeletingPromotionId] = useState<number | null>(null)
  const [pendingDeletePromotion, setPendingDeletePromotion] = useState<Promotion | null>(null)
  const [form, setForm] = useState({
    name: '',
    type: 'percent' as Promotion['type'],
    value: '25',
    buyQuantity: '1',
    getQuantity: '1',
    expiryWithinDays: '60',
    start_date: '',
    end_date: '',
    active: true,
  })

  const selectedBatches = useMemo(
    () => nearExpiry.filter((batch) => selectedBatchIds.includes(batch.id)),
    [nearExpiry, selectedBatchIds]
  )

  const targetedActiveBatchIds = useMemo(() => {
    const set = new Set<number>()
    promotions.forEach((p) => {
      if (p.active_now) {
        p.targets.forEach((t) => set.add(t.batch_id))
      }
    })
    return set
  }, [promotions])

  const loadData = async () => {
    setLoading(true)
    setError('')
    try {
      const [promotionsRes, nearExpiryRes] = await Promise.all([
        fetch('/api/promotions'),
        fetch('/api/batches/near-expiry?days=60'),
      ])

      if (!promotionsRes.ok) throw new Error('Failed to load promotions')
      if (!nearExpiryRes.ok) throw new Error('Failed to load near-expiry batches')

      const promotionsData = await promotionsRes.json()
      const nearExpiryData = await nearExpiryRes.json()

      setPromotions(promotionsData)
      setNearExpiry(nearExpiryData.batches ?? [])
    } catch (err: any) {
      setError(err.message || 'Failed to load promotions page')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const user = getStoredUser()
    if (!user || user.role !== 'Admin') {
      router.replace('/dashboard')
      return
    }

    void loadData()
  }, [router])

  const toggleBatch = (batchId: number) => {
    setSelectedBatchIds((prev) =>
      prev.includes(batchId) ? prev.filter((id) => id !== batchId) : [...prev, batchId]
    )
  }

  const detachBatchFromPromotion = async (promotionId: number, batchId: number) => {
    setDetaching({ promotionId, batchId })
    setError('')
    try {
      const response = await fetch(`/api/promotions/${promotionId}/detach-batches`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildActorHeaders(),
        },
        body: JSON.stringify({ batch_ids: [batchId] }),
      })

      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || 'Failed to remove batch from promotion')
      }

      setSelectedBatchIds((prev) => prev.filter((id) => id !== batchId))
      await loadData()
    } catch (err: any) {
      setError(err.message || 'Failed to remove batch from promotion')
    } finally {
      setDetaching(null)
    }
  }

  const deletePromotion = async (promotionId: number) => {
    setDeletingPromotionId(promotionId)
    setError('')
    try {
      const response = await fetch(`/api/promotions/${promotionId}`, {
        method: 'DELETE',
        headers: buildActorHeaders(),
      })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || 'Failed to delete promotion')
      }

      await loadData()
    } catch (err: any) {
      setError(err.message || 'Failed to delete promotion')
    } finally {
      setDeletingPromotionId(null)
      setPendingDeletePromotion(null)
    }
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError('')

    try {
      const filteredBatchIds = selectedBatchIds.filter((id) => !targetedActiveBatchIds.has(id))
      const payload = {
        name: form.name,
        type: form.type,
        value: form.type === 'bogo' ? null : Number(form.value),
        rule:
          form.type === 'bogo'
            ? { buyQuantity: Number(form.buyQuantity), getQuantity: Number(form.getQuantity) }
            : { expiryWithinDays: Number(form.expiryWithinDays) },
        start_date: form.start_date || null,
        end_date: form.end_date || null,
        active: form.active,
        batch_ids: filteredBatchIds,
      }

      const response = await fetch('/api/promotions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildActorHeaders(),
        },
        body: JSON.stringify(payload),
      })

      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || 'Failed to create promotion')
      }

      setForm({
        name: '',
        type: 'percent',
        value: '25',
        buyQuantity: '1',
        getQuantity: '1',
        expiryWithinDays: '60',
        start_date: '',
        end_date: '',
        active: true,
      })
      setSelectedBatchIds([])
      await loadData()
    } catch (err: any) {
      setError(err.message || 'Failed to create promotion')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <div className="py-8 text-center text-sm text-slate-500">Loading promotions...</div>
  }

  return (
    <div className="space-y-6">
      {error && <ErrorModal open={!!error} title="Error" message={error} onClose={() => setError('')} />}

      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold text-slate-900">Promotions</h1>
        <p className="text-sm text-slate-600">
          Create batch-specific promotions for near-expiry stock. Non-targeted batches stay unchanged.
        </p>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <form onSubmit={handleSubmit} className="card space-y-4 p-4 sm:p-5">
          <div>
            <label className="block text-sm font-semibold text-slate-900">Promotion name</label>
            <input
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              className="input-field mt-1"
              placeholder="e.g., Near-expiry sale for Amoxicillin"
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-semibold text-slate-900">Type</label>
              <select
                value={form.type}
                onChange={(e) => setForm((prev) => ({ ...prev, type: e.target.value as Promotion['type'] }))}
                className="input-field mt-1"
              >
                <option value="percent">Percent discount</option>
                <option value="fixed">Fixed discount</option>
                <option value="bogo">Buy 1 Take 1</option>
              </select>
            </div>

            {form.type !== 'bogo' ? (
              <div>
                <label className="block text-sm font-semibold text-slate-900">
                  {form.type === 'percent' ? 'Discount %' : 'Discount amount'}
                </label>
                <input
                  type="number"
                  min="0"
                  step={form.type === 'percent' ? '1' : '0.01'}
                  value={form.value}
                  onChange={(e) => setForm((prev) => ({ ...prev, value: e.target.value }))}
                  className="input-field mt-1"
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-slate-900">Buy qty</label>
                  <input
                    type="number"
                    min="1"
                    value={form.buyQuantity}
                    onChange={(e) => setForm((prev) => ({ ...prev, buyQuantity: e.target.value }))}
                    className="input-field mt-1"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-900">Get qty</label>
                  <input
                    type="number"
                    min="1"
                    value={form.getQuantity}
                    onChange={(e) => setForm((prev) => ({ ...prev, getQuantity: e.target.value }))}
                    className="input-field mt-1"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-semibold text-slate-900">Start date</label>
              <input
                type="date"
                value={form.start_date}
                onChange={(e) => setForm((prev) => ({ ...prev, start_date: e.target.value }))}
                className="input-field mt-1"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-900">End date</label>
              <input
                type="date"
                value={form.end_date}
                onChange={(e) => setForm((prev) => ({ ...prev, end_date: e.target.value }))}
                className="input-field mt-1"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-900">
              Near-expiry window (days)
            </label>
            <input
              type="number"
              min="1"
              value={form.expiryWithinDays}
              onChange={(e) => setForm((prev) => ({ ...prev, expiryWithinDays: e.target.value }))}
              className="input-field mt-1"
            />
            <p className="mt-1 text-xs text-slate-500">Used for the helper table below.</p>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-900">Target batches</label>
            <div className="mt-2 max-h-80 overflow-auto rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              {nearExpiry.length === 0 ? (
                <p className="text-sm text-slate-500">No near-expiry batches found.</p>
              ) : (
                <div className="space-y-2">
                  {nearExpiry
                    .filter((batch) => !targetedActiveBatchIds.has(batch.id))
                    .map((batch) => {
                    const checked = selectedBatchIds.includes(batch.id)
                    return (
                      <label
                        key={batch.id}
                        className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2 text-sm transition ${
                          checked ? 'border-emerald-400 bg-emerald-50' : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleBatch(batch.id)}
                            className="mt-1 h-4 w-4 accent-emerald-600"
                          />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-slate-900">{batch.medicine.medicine_name}</p>
                          <p className="text-xs text-slate-500">
                            Batch #{batch.batch_number} · Expiry {formatDate(batch.expiry_date)} · Qty {batch.quantity_remaining}
                          </p>
                          <p className="mt-1 text-xs text-slate-600">
                            SRP {formatCurrency(batch.medicine.selling_price)} · Reseller {formatCurrency(batch.medicine.reseller_price)} · Wholesaler {formatCurrency(batch.medicine.wholesaler_price)}
                          </p>
                        </div>
                      </label>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : 'Create promotion'}
            </button>
            <button type="button" className="btn-secondary" onClick={loadData}>
              Refresh data
            </button>
          </div>
        </form>

        <div className="space-y-4">
          <div className="card p-4 sm:p-5">
            <h2 className="text-base font-semibold text-slate-900">Selected batches</h2>
            <p className="mt-1 text-sm text-slate-600">{selectedBatches.length} batch(es) selected.</p>
            {selectedBatches.length > 0 && (
              <div className="mt-3 space-y-2">
                {selectedBatches.map((batch) => (
                  <div key={batch.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                    <p className="font-medium text-slate-900">{batch.medicine.medicine_name}</p>
                    <p className="text-xs text-slate-500">Batch #{batch.batch_number} · {formatDate(batch.expiry_date)}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card p-4 sm:p-5">
            <h2 className="text-base font-semibold text-slate-900">Active promotions</h2>
            <div className="mt-3 space-y-3">
              {promotions.length === 0 ? (
                <p className="text-sm text-slate-500">No promotions created yet.</p>
              ) : (
                promotions.map((promotion) => (
                  <div key={promotion.id} className="rounded-xl border border-slate-200 bg-white p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900">{promotion.name}</p>
                        <p className="text-xs text-slate-500">
                          {promotion.type === 'bogo'
                            ? `BOGO ${promotion.rule?.buyQuantity ?? 1} + ${promotion.rule?.getQuantity ?? 1}`
                            : promotion.type === 'percent'
                              ? `${promotion.value ?? 0}% off`
                              : `${formatCurrency(promotion.value ?? 0)} off`}
                        </p>
                      </div>
                      <span className={`badge-status ${promotion.active_now ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                        {promotion.active_now ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setPendingDeletePromotion(promotion)}
                        disabled={deletingPromotionId === promotion.id}
                        className="btn-danger px-3 py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {deletingPromotionId === promotion.id ? 'Deleting...' : 'Delete promotion'}
                      </button>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      {promotion.targets.length} batch(es) targeted
                    </p>
                    {promotion.targets.length > 0 && (
                      <div className="mt-3 space-y-2">
                        {promotion.targets.map((target) => (
                          <div key={target.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-slate-900">Batch #{target.batch.batch_number}</p>
                              <p className="text-[11px] text-slate-500">{target.batch.medicine.medicine_name} · Qty {target.batch.quantity_remaining}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => detachBatchFromPromotion(promotion.id, target.batch_id)}
                              disabled={detaching?.promotionId === promotion.id && detaching?.batchId === target.batch_id}
                              className="btn-danger px-2.5 py-1 text-[11px] disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {detaching?.promotionId === promotion.id && detaching?.batchId === target.batch_id ? 'Removing...' : 'Remove batch'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
      <ConfirmModal
        open={!!pendingDeletePromotion}
        title="Delete Promotion"
        message={
          pendingDeletePromotion
            ? `Delete promotion ${pendingDeletePromotion.name}? This will remove it and its targeted batches from the promotion.`
            : ''
        }
        confirmLabel="Delete promotion"
        cancelLabel="Keep promotion"
        tone="danger"
        loading={pendingDeletePromotion ? deletingPromotionId === pendingDeletePromotion.id : false}
        onConfirm={() => pendingDeletePromotion && deletePromotion(pendingDeletePromotion.id)}
        onClose={() => {
          if (!pendingDeletePromotion || deletingPromotionId !== pendingDeletePromotion.id) {
            setPendingDeletePromotion(null)
          }
        }}
      />
    </div>
  )
}

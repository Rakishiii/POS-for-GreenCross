'use client'

import { formatCurrency, formatDate, plural, formatExpiry } from '@/lib/format'
import PrintButton from '@/app/components/PrintButton'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getStoredUser } from '@/lib/session'
import ErrorModal from '@/app/components/ErrorModal'
import { promotionDatesError, promotionValueError } from '@/lib/promotions'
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
  rule: { expiryWithinDays?: number; expiryCutoffDate?: string; buyQuantity?: number; getQuantity?: number } | null
  start_date: string | null
  end_date: string | null
  active: boolean
  active_now: boolean
  targets: PromotionTarget[]
}

function toDateInputValue(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function defaultExpiryCutoffDate() {
  const date = new Date()
  date.setDate(date.getDate() + 60)
  return toDateInputValue(date)
}

export default function PromotionsPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [loadingBatches, setLoadingBatches] = useState(false)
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
    expiryCutoffDate: defaultExpiryCutoffDate(),
    start_date: '',
    end_date: '',
    active: true,
  })
  const todayInputValue = toDateInputValue(new Date())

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

  const availableNearExpiry = useMemo(
    () => nearExpiry.filter((batch) => !targetedActiveBatchIds.has(batch.id)),
    [nearExpiry, targetedActiveBatchIds]
  )

  const loadData = async (
    expiryCutoffDate = form.expiryCutoffDate,
    options: { fullPageLoading?: boolean } = { fullPageLoading: true }
  ) => {
    if (options.fullPageLoading) {
      setLoading(true)
    } else {
      setLoadingBatches(true)
    }
    setError('')
    try {
      const params = new URLSearchParams()
      if (expiryCutoffDate) params.set('cutoffDate', expiryCutoffDate)

      const [promotionsRes, nearExpiryRes] = await Promise.all([
        fetch('/api/promotions', { cache: 'no-store' }),
        fetch(`/api/batches/near-expiry?${params.toString()}`, { cache: 'no-store' }),
      ])

      if (!promotionsRes.ok) throw new Error('Failed to load promotions')
      if (!nearExpiryRes.ok) throw new Error('Failed to load near-expiry batches')

      const promotionsData = await promotionsRes.json()
      const nearExpiryData = await nearExpiryRes.json()

      setPromotions(promotionsData)
      setNearExpiry(nearExpiryData.batches ?? [])
      const visibleBatchIds = new Set<number>((nearExpiryData.batches ?? []).map((batch: NearExpiryBatch) => batch.id))
      setSelectedBatchIds((prev) => prev.filter((id) => visibleBatchIds.has(id)))
    } catch (err: any) {
      setError(err.message || 'Failed to load promotions page')
    } finally {
      if (options.fullPageLoading) {
        setLoading(false)
      } else {
        setLoadingBatches(false)
      }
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

  const changeExpiryCutoffDate = (value: string) => {
    setForm((prev) => ({ ...prev, expiryCutoffDate: value }))
    if (value) {
      void loadData(value, { fullPageLoading: false })
    } else {
      setNearExpiry([])
      setSelectedBatchIds([])
    }
  }

  const detachBatchFromPromotion = async (promotionId: number, batchId: number) => {
    setDetaching({ promotionId, batchId })
    setError('')
    try {
      const response = await fetch(`/api/promotions/${promotionId}/detach-batches`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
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
      if (!form.expiryCutoffDate) {
        throw new Error('Choose an expiry cutoff date before creating a promotion')
      }
      const valueError = promotionValueError(form.type, form.value)
      if (valueError) throw new Error(valueError)
      const datesError = promotionDatesError(form.start_date, form.end_date)
      if (datesError) throw new Error(datesError)

      const visibleBatchIds = new Set(nearExpiry.map((batch) => batch.id))
      const filteredBatchIds = selectedBatchIds.filter(
        (id) => visibleBatchIds.has(id) && !targetedActiveBatchIds.has(id)
      )
      const payload = {
        name: form.name,
        type: form.type,
        value: form.type === 'bogo' ? null : Number(form.value),
        rule:
          form.type === 'bogo'
            ? {
                buyQuantity: Number(form.buyQuantity),
                getQuantity: Number(form.getQuantity),
                expiryCutoffDate: form.expiryCutoffDate,
              }
            : { expiryCutoffDate: form.expiryCutoffDate },
        start_date: form.start_date || null,
        end_date: form.end_date || null,
        active: form.active,
        batch_ids: filteredBatchIds,
      }

      const response = await fetch('/api/promotions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      })

      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || 'Failed to create promotion')
      }

      const resetExpiryCutoffDate = defaultExpiryCutoffDate()
      setForm({
        name: '',
        type: 'percent',
        value: '25',
        buyQuantity: '1',
        getQuantity: '1',
        expiryCutoffDate: resetExpiryCutoffDate,
        start_date: '',
        end_date: '',
        active: true,
      })
      setSelectedBatchIds([])
      await loadData(resetExpiryCutoffDate)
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

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-2">
          <h1>Promotions</h1>
          <p className="text-sm text-slate-600">
            Create batch-specific promotions for near-expiry stock. Non-targeted batches stay unchanged.
          </p>
        </div>
        <PrintButton label="Print promotions" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <form onSubmit={handleSubmit} className="card space-y-4 p-4 sm:p-5">
          <div>
            <label htmlFor="promo-name" className="block text-sm font-semibold text-slate-900">Promotion name</label>
            <input id="promo-name"
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              className="input-field mt-1"
              placeholder="e.g., Near-expiry sale for Amoxicillin"
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="promo-type" className="block text-sm font-semibold text-slate-900">Type</label>
              <select id="promo-type"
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
                <label htmlFor="promo-value" className="block text-sm font-semibold text-slate-900">
                  {form.type === 'percent' ? 'Discount %' : 'Discount amount'}
                </label>
                <input id="promo-value"
                  type="number"
                  min="0"
                  max={form.type === 'percent' ? 99 : undefined}
                  step={form.type === 'percent' ? '1' : '0.01'}
                  value={form.value}
                  onChange={(e) => setForm((prev) => ({ ...prev, value: e.target.value }))}
                  className="input-field mt-1"
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="promo-buy" className="block text-sm font-semibold text-slate-900">Buy qty</label>
                  <input id="promo-buy"
                    type="number"
                    min="1"
                    value={form.buyQuantity}
                    onChange={(e) => setForm((prev) => ({ ...prev, buyQuantity: e.target.value }))}
                    className="input-field mt-1"
                  />
                </div>
                <div>
                  <label htmlFor="promo-get" className="block text-sm font-semibold text-slate-900">Get qty</label>
                  <input id="promo-get"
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
              <label htmlFor="promo-start" className="block text-sm font-semibold text-slate-900">Start date</label>
              <input id="promo-start"
                type="date"
                value={form.start_date}
                onChange={(e) => setForm((prev) => ({ ...prev, start_date: e.target.value }))}
                className="input-field mt-1"
              />
            </div>
            <div>
              <label htmlFor="promo-end" className="block text-sm font-semibold text-slate-900">End date</label>
              <input id="promo-end"
                type="date"
                value={form.end_date}
                onChange={(e) => setForm((prev) => ({ ...prev, end_date: e.target.value }))}
                className="input-field mt-1"
              />
            </div>
          </div>

          <div>
            <label htmlFor="promo-cutoff" className="block text-sm font-semibold text-slate-900">
              Expiry cutoff date
            </label>
            <input id="promo-cutoff"
              type="date"
              min={todayInputValue}
              value={form.expiryCutoffDate}
              onChange={(e) => changeExpiryCutoffDate(e.target.value)}
              className="input-field mt-1"
              required
            />
            <p className="mt-1 text-xs text-slate-500">
              Batches expiring from today through this date can be selected below.
            </p>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-900">Target batches</label>
            <div className="mt-2 max-h-80 overflow-auto rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              {loadingBatches ? (
                <p className="text-sm text-slate-500">Loading eligible batches...</p>
              ) : nearExpiry.length === 0 ? (
                <p className="text-sm text-slate-500">No near-expiry batches found.</p>
              ) : availableNearExpiry.length === 0 ? (
                <p className="text-sm text-slate-500">All eligible batches are already targeted by active promotions.</p>
              ) : (
                <div className="space-y-2">
                  {availableNearExpiry.map((batch) => {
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
                            Batch #{batch.batch_number}, Expiry {formatExpiry(batch.expiry_date)}, Qty {batch.quantity_remaining}
                          </p>
                          <p className="mt-1 text-xs text-slate-600">
                            SRP {formatCurrency(batch.medicine.selling_price)}, Reseller {formatCurrency(batch.medicine.reseller_price)}, Wholesaler {formatCurrency(batch.medicine.wholesaler_price)}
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
            <button type="button" className="btn-secondary" onClick={() => loadData(form.expiryCutoffDate)}>
              Refresh data
            </button>
          </div>
        </form>

        <div className="space-y-4">
          <div className="card p-4 sm:p-5">
            <h2 className="text-base font-semibold text-slate-900">Selected batches</h2>
            <p className="mt-1 text-sm text-slate-600">{plural(selectedBatches.length, 'batch', 'batches')} selected.</p>
            {selectedBatches.length > 0 && (
              <div className="mt-3 space-y-2">
                {selectedBatches.map((batch) => (
                  <div key={batch.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                    <p className="font-medium text-slate-900">{batch.medicine.medicine_name}</p>
                    <p className="text-xs text-slate-500">Batch #{batch.batch_number}, {formatExpiry(batch.expiry_date)}</p>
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
                        {(promotion.start_date || promotion.end_date) && (
                          <p className="mt-0.5 text-xs text-slate-500">
                            {promotion.start_date && promotion.end_date
                              ? `Runs ${formatDate(promotion.start_date)} – ${formatDate(promotion.end_date)}`
                              : promotion.end_date
                                ? `Ends ${formatDate(promotion.end_date)}`
                                : `Starts ${formatDate(promotion.start_date)}`}
                          </p>
                        )}
                        {promotion.rule?.expiryCutoffDate && (
                          <p className="mt-0.5 text-xs text-slate-500">
                            For batches expiring by {formatDate(promotion.rule.expiryCutoffDate)}
                          </p>
                        )}
                        {!promotion.rule?.expiryCutoffDate && promotion.rule?.expiryWithinDays && (
                          <p className="mt-0.5 text-xs text-slate-500">
                            For batches expiring within {plural(Number(promotion.rule.expiryWithinDays) || 0, 'day')}
                          </p>
                        )}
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
                      {plural(promotion.targets.length, 'batch', 'batches')} targeted
                    </p>
                    {promotion.targets.length > 0 && (
                      <div className="mt-3 space-y-2">
                        {promotion.targets.map((target) => (
                          <div key={target.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-slate-900">Batch #{target.batch.batch_number}</p>
                              <p className="text-[11px] text-slate-500">{target.batch.medicine.medicine_name}, Qty {target.batch.quantity_remaining}</p>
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

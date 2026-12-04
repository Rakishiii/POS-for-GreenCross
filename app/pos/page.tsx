'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getStoredUser, type SessionUser } from '@/lib/session'
import ErrorModal from '@/app/components/ErrorModal'
import FailedQueuedSales from './FailedQueuedSales'
import { getPriceByMode, usePriceMode } from '@/lib/pricing'
import { formatCurrency, getGenericDisplay, parseGenericNames } from '@/lib/format'
import { roleAtLeast } from '@/lib/roles'
import {
  OFFLINE_QUEUE_EVENT,
  applySaleToMedicineCache,
  createClientId,
  cacheMedicines,
  enqueueSale,
  getCachedMedicines,
  getQueuedSalesCount,
  type OfflineMedicine,
  type SalePayload,
} from '@/lib/offline-pos'

type Medicine = {
  id: number
  medicine_name: string
  generic_name?: string | null
  generic_names?: string[] | string | null
  strength?: string | null
  selling_price: number
  wholesaler_price?: number | null
  reseller_price?: number | null
  quantity_in_stock: number
  requires_prescription: boolean
  batches?: Array<{
    id: number
    batch_number?: string
    quantity_remaining: number
    is_active?: boolean
    expiry_date?: string | Date | null
    cost_price?: number | null
    wholesaler_price?: number | null
    reseller_price?: number | null
    selling_price?: number | null
  }>
}

type CartItem = Medicine & {
  cart_key: string
  cart_quantity: number
  unit_price: number
  original_price: number
  discount_percent: number
  batch_id?: number | null
  promotion_id?: number | null
  promotion?: AppliedPromotion | null
  sale_label: string
}
type AppliedPromotion = {
  id: number
  name: string
  type: string
  value?: number | null
  rule?: any
  eligibleQuantity?: number
  batchId?: number | null
  batchNumber?: string | null
  batchRemaining?: number | null
}

type StockBreakdown = {
  regularStock: number
  promoStock: number
  promoBatchId: number | null
  regularBatches: NonNullable<Medicine['batches']>
  promoBatch: NonNullable<Medicine['batches']>[number] | null
}

function pickPrice(...values: Array<number | string | null | undefined>) {
  for (const value of values) {
    const parsed = Number(value)
    if (Number.isFinite(parsed) && parsed > 0) return parsed
  }
  return 0
}

const SEARCH_DEBOUNCE_MS = 120
const MAX_SEARCH_RESULTS = 30
const PROMOTION_REFRESH_MS = 60_000

type IndexedMedicine = { medicine: Medicine; haystack: string }

export default function POSPage() {
  const router = useRouter()
  const [medicines, setMedicines] = useState<Medicine[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [cart, setCart] = useState<CartItem[]>([])
  const [editQty, setEditQty] = useState<Record<string, string>>({})
  const [alerts, setAlerts] = useState<string[]>([])
  const [discountType, setDiscountType] = useState<'none' | 'senior' | 'custom'>('none')
  const [customDiscount, setCustomDiscount] = useState<number>(0)
  const [paymentMethod, setPaymentMethod] = useState<string>('Cash')
  const [isProcessing, setIsProcessing] = useState(false)
  const [modalMessage, setModalMessage] = useState<string | null>(null)
  const [modalTitle, setModalTitle] = useState<string | null>(null)
  const [isOffline, setIsOffline] = useState(false)
  const [queuedSalesCount, setQueuedSalesCount] = useState<number>(0)
  const [showFailedModal, setShowFailedModal] = useState(false)
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null)
  const [promotionsMap, setPromotionsMap] = useState<Record<number, AppliedPromotion | null>>({})
  const [priceMode] = usePriceMode()
  const [customerName, setCustomerName] = useState('')
  const [prescriptionReference, setPrescriptionReference] = useState('')
  const [prescriptionPatient, setPrescriptionPatient] = useState('')
  const [prescriptionDoctor, setPrescriptionDoctor] = useState('')
  const [selectedBatchByMedicineId, setSelectedBatchByMedicineId] = useState<Record<number, string>>({})

  const requiresCustomerName = priceMode !== 'srp'
  const canSelectBatch = roleAtLeast(currentUser?.role, 'Manager')
  const hasPrescriptionItems = cart.some((item) => item.requires_prescription)

  const loadPromotions = useCallback(async () => {
    try {
      const res = await fetch('/api/promotions?active=true', { cache: 'no-store' })
      if (!res.ok) return
      const data = await res.json()
      const map: Record<number, AppliedPromotion | null> = {}
      data.forEach((p: any) => {
        ;(p.targets || []).forEach((t: any) => {
          const medId = t.batch?.medicine?.id
          if (medId && !map[medId]) {
            map[medId] = {
              id: p.id,
              name: p.name,
              type: p.type,
              value: p.value,
              rule: p.rule,
              eligibleQuantity: t.batch?.quantity_remaining ?? 0,
              batchId: t.batch?.id ?? null,
              batchNumber: t.batch?.batch_number ?? null,
              batchRemaining: t.batch?.quantity_remaining ?? null,
            }
          }
        })
      })
      setPromotionsMap(map)
    } catch {
      // offline: keep the last loaded promotions
    }
  }, [])

  const refreshQueueCount = useCallback(async () => {
    setQueuedSalesCount(await getQueuedSalesCount())
  }, [])

  // Load products once (server first, device cache when offline) and keep promotions fresh.
  useEffect(() => {
    setCurrentUser(getStoredUser())
    setIsOffline(!navigator.onLine)
    let cancelled = false

    void (async () => {
      try {
        const res = await fetch('/api/medicines', { cache: 'no-store' })
        if (!res.ok) throw new Error('Failed to load products')
        const data: Medicine[] = await res.json()
        if (!cancelled) setMedicines(data)
        void cacheMedicines(data as unknown as OfflineMedicine[]).catch(() => {})
      } catch {
        const cached = await getCachedMedicines().catch(() => [])
        if (!cancelled) setMedicines(cached as unknown as Medicine[])
      }
    })()

    void loadPromotions()
    void refreshQueueCount()

    const promoInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadPromotions()
    }, PROMOTION_REFRESH_MS)
    const onFocus = () => void loadPromotions()
    const onQueueEvent = () => void refreshQueueCount()
    const onOnline = () => setIsOffline(false)
    const onOffline = () => setIsOffline(true)

    window.addEventListener('focus', onFocus)
    window.addEventListener(OFFLINE_QUEUE_EVENT, onQueueEvent)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)

    return () => {
      cancelled = true
      window.clearInterval(promoInterval)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener(OFFLINE_QUEUE_EVENT, onQueueEvent)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [loadPromotions, refreshQueueCount])

  useEffect(() => {
    if (!requiresCustomerName) {
      setCustomerName('')
    }
  }, [requiresCustomerName])

  useEffect(() => {
    if (!canSelectBatch) {
      setSelectedBatchByMedicineId({})
    }
  }, [canSelectBatch])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(searchQuery.trim().toLowerCase()), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [searchQuery])

  // Lower-cased search text per product, built once per product list.
  const searchIndex = useMemo<IndexedMedicine[]>(
    () =>
      medicines.map((medicine) => ({
        medicine,
        haystack: [medicine.medicine_name, medicine.generic_name, ...parseGenericNames(medicine.generic_names)]
          .filter(Boolean)
          .join(' ')
          .toLowerCase(),
      })),
    [medicines]
  )

  const searchResults = useMemo(() => {
    if (!debouncedQuery) return []
    const results: Medicine[] = []
    for (const entry of searchIndex) {
      if (entry.haystack.includes(debouncedQuery)) {
        results.push(entry.medicine)
        if (results.length >= MAX_SEARCH_RESULTS) break
      }
    }
    return results
  }, [debouncedQuery, searchIndex])

  const getPromotionLabel = useCallback((promotion: AppliedPromotion | null | undefined) => {
    if (!promotion) return ''
    if (promotion.type === 'percent' && promotion.value !== null && promotion.value !== undefined) {
      return `${promotion.value}% off`
    }
    if (promotion.type === 'fixed' && promotion.value !== null && promotion.value !== undefined) {
      return `-${formatCurrency(promotion.value)}`
    }
    return promotion.name
  }, [])

  const getBatchModePrice = useCallback((batch: NonNullable<Medicine['batches']>[number] | null | undefined, medicine: Medicine) => {
    if (!batch) return getPriceByMode(medicine, priceMode)

    switch (priceMode) {
      case 'reseller':
        return pickPrice(batch.reseller_price, medicine.reseller_price, batch.selling_price, medicine.selling_price)
      case 'wholesaler':
        return pickPrice(batch.wholesaler_price, medicine.wholesaler_price, batch.selling_price, medicine.selling_price)
      default:
        return pickPrice(batch.selling_price, medicine.selling_price)
    }
  }, [priceMode])

  const getPromotionPricing = useCallback((medicine: Medicine) => {
    const promotion = promotionsMap[medicine.id]
    const promoBatch = medicine.batches?.find((batch) => batch.id === promotion?.batchId) ?? null
    const basePrice = getBatchModePrice(promoBatch, medicine)

    if (!promotion) {
      return { basePrice, promoPrice: null as number | null, promotion: null }
    }

    if (promotion.type === 'percent' && promotion.value) {
      return { basePrice, promoPrice: Math.max(0, basePrice * (1 - promotion.value / 100)), promotion }
    }

    if (promotion.type === 'fixed' && promotion.value) {
      return { basePrice, promoPrice: Math.max(0, basePrice - promotion.value), promotion }
    }

    return { basePrice, promoPrice: basePrice, promotion }
  }, [getBatchModePrice, promotionsMap])

  const getStockBreakdown = useCallback((medicine: Medicine): StockBreakdown => {
    const promotion = promotionsMap[medicine.id]
    const activeBatches = (medicine.batches ?? [])
      .filter((batch) => batch.is_active !== false && batch.quantity_remaining > 0)
      .sort((a, b) => {
        const aTime = a.expiry_date ? new Date(a.expiry_date).getTime() : 0
        const bTime = b.expiry_date ? new Date(b.expiry_date).getTime() : 0
        return aTime - bTime
      })

    const promoBatch = promotion?.batchId
      ? activeBatches.find((batch) => batch.id === promotion.batchId) ?? null
      : null
    const promoBatchId = promoBatch?.id ?? null
    const regularBatches = activeBatches.filter((batch) => batch.id !== promoBatchId)

    return {
      regularStock: regularBatches.reduce((sum, batch) => sum + batch.quantity_remaining, 0),
      promoStock: promoBatch?.quantity_remaining ?? 0,
      promoBatchId,
      regularBatches,
      promoBatch,
    }
  }, [promotionsMap])

  const addToCart = useCallback((payload: {
    medicine: Medicine
    cartKey: string
    unitPrice: number
    availableStock: number
    batchId?: number | null
    promotion?: AppliedPromotion | null
    saleLabel: string
  }) => {
    const { medicine, cartKey, unitPrice, availableStock, batchId, promotion, saleLabel } = payload
    setCart((prev) => {
      const existing = prev.find((p) => p.cart_key === cartKey)
      if (existing) {
        return prev.map((p) => (p.cart_key === cartKey ? { ...p, cart_quantity: Math.min(p.cart_quantity + 1, p.quantity_in_stock) } : p))
      }
      return [{
        ...medicine,
        cart_key: cartKey,
        cart_quantity: 1,
        quantity_in_stock: availableStock,
        unit_price: unitPrice,
        original_price: unitPrice,
        discount_percent: 0,
        batch_id: batchId ?? null,
        promotion_id: promotion?.id ?? null,
        promotion: promotion ?? undefined,
        sale_label: saleLabel,
      }, ...prev]
    })
  }, [])

  const applyLineDiscount = useCallback((cartKey: string, discountPercent: number) => {
    setCart((prev) => prev.map((item) => {
      if (item.cart_key !== cartKey) return item

      const originalPrice = item.original_price || item.unit_price
      return {
        ...item,
        original_price: originalPrice,
        unit_price: Math.max(0, originalPrice * (1 - discountPercent / 100)),
        discount_percent: discountPercent,
      }
    }))
  }, [])

  const clearLineDiscount = useCallback((cartKey: string) => {
    setCart((prev) => prev.map((item) => (
      item.cart_key !== cartKey
        ? item
        : { ...item, unit_price: item.original_price || item.unit_price, discount_percent: 0 }
    )))
  }, [])

  const updateQuantity = useCallback((cartKey: string, qty: number) => {
    setCart((prev) => prev.map((p) => (p.cart_key === cartKey ? { ...p, cart_quantity: Math.max(1, Math.min(qty, p.quantity_in_stock)) } : p)))
  }, [])

  const removeFromCart = useCallback((cartKey: string) => setCart((prev) => prev.filter((p) => p.cart_key !== cartKey)), [])

  const { subtotal, discountAmount, finalTotal } = useMemo(() => {
    const subtotal = cart.reduce((s, it) => s + it.unit_price * it.cart_quantity, 0)
    let discountAmount = 0
    if (discountType === 'senior') discountAmount = subtotal * 0.2
    if (discountType === 'custom') discountAmount = (Math.min(100, Math.max(0, customDiscount)) / 100) * subtotal
    return { subtotal, discountAmount, finalTotal: Math.max(0, subtotal - discountAmount) }
  }, [cart, customDiscount, discountType])

  const resetAfterQueuedSale = useCallback(() => {
    setCart([])
    setAlerts([])
    setDiscountType('none')
    setCustomDiscount(0)
    setPrescriptionReference('')
    setPrescriptionPatient('')
    setPrescriptionDoctor('')
  }, [])

  const queueSaleForLater = useCallback(
    async (saleData: SalePayload, clientId: string) => {
      await enqueueSale(saleData, clientId)
      await applySaleToMedicineCache(saleData)
      await refreshQueueCount()
      resetAfterQueuedSale()
      setIsProcessing(false)
      setModalTitle('Offline')
      setModalMessage('You are offline. This sale was saved locally and will sync automatically once the connection returns.')
    },
    [refreshQueueCount, resetAfterQueuedSale]
  )

  async function completeSale() {
    if (cart.length === 0) {
      setModalTitle('Cart empty')
      setModalMessage('Cart is empty.')
      return
    }

    if (!currentUser) {
      setModalTitle('Authentication required')
      setModalMessage('Please log in again')
      router.replace('/login')
      return
    }

    if (requiresCustomerName && !customerName.trim()) {
      setModalTitle('Customer name required')
      setModalMessage('Please enter the reseller or wholesaler customer name before completing this sale.')
      return
    }

    if (hasPrescriptionItems && (!prescriptionReference.trim() || !prescriptionPatient.trim())) {
      setModalTitle('Prescription details required')
      setModalMessage('Please enter the prescription number/reference and patient name before completing this sale.')
      return
    }

    setIsProcessing(true)
    const saleItems: SalePayload['items'] = cart.map((item) => {
      // Buy-X-take-Y promos hand over extra units; the server re-checks this.
      let stock_quantity = item.cart_quantity
      const rule = item.promotion?.type === 'bogo' ? item.promotion.rule : null
      if (rule) {
        try {
          const parsed = typeof rule === 'string' ? JSON.parse(rule) : rule
          stock_quantity = item.cart_quantity * (Number(parsed?.buyQuantity || 1) + Number(parsed?.getQuantity || 0))
        } catch {
          stock_quantity = item.cart_quantity
        }
      }

      return {
        medicine_id: item.id,
        batch_id: item.batch_id ?? null,
        quantity: item.cart_quantity,
        stock_quantity,
        original_price: item.original_price || item.unit_price,
        discount_percent: item.discount_percent || 0,
        price: item.unit_price,
      }
    })

    // Same id for the live attempt and any offline retry, so the server never records the sale twice.
    const clientId = createClientId()
    const saleData: SalePayload = {
      client_id: clientId,
      total_amount: subtotal,
      discount_amount: discountAmount,
      final_amount: finalTotal,
      payment_method: paymentMethod,
      customer_name: requiresCustomerName ? customerName.trim() : null,
      prescription_reference: hasPrescriptionItems ? prescriptionReference.trim() : null,
      prescription_patient: hasPrescriptionItems ? prescriptionPatient.trim() : null,
      prescription_doctor: hasPrescriptionItems && prescriptionDoctor.trim() ? prescriptionDoctor.trim() : null,
      pharmacist_name: currentUser.name,
      user_id: currentUser.id,
      items: saleItems,
    }

    if (!window.navigator.onLine) {
      await queueSaleForLater(saleData, clientId)
      return
    }

    try {
      const response = await fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(saleData),
      })

      const result = await response.json().catch(() => ({}))
      if (response.ok && result.saleId) {
        router.push(`/receipt/${result.saleId}`)
        return
      }

      if (response.status === 401) {
        setModalTitle('Session ended')
        setModalMessage('Your login has expired. Please log in again. The sale was not recorded.')
      } else {
        setModalTitle('Sale error')
        setModalMessage(`Error: ${result.error || 'Failed to complete sale'}`)
      }
      setIsProcessing(false)
    } catch {
      // The laptop or router can't be reached: keep the sale on this device.
      await queueSaleForLater(saleData, clientId)
    }
  }

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-2xl font-semibold text-slate-900">Point of Sale</h1>
        <p className="mt-1 text-sm text-slate-600">Search medicines, build cart, and complete sales</p>
        <div className="mt-2 inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
          Price mode: {priceMode.toUpperCase()}
        </div>
      </div>

      {(isOffline || queuedSalesCount > 0) && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-sm text-emerald-900">
          {isOffline && <p>Offline mode is active. Sales will be queued on this device until the connection is back.</p>}
          {!isOffline && queuedSalesCount > 0 && <p>{queuedSalesCount} queued sale(s) are waiting to sync.</p>}
          <div className="mt-2">
            <button onClick={() => setShowFailedModal(true)} className="rounded-md bg-rose-50 px-2 py-1 text-sm font-semibold text-rose-700 hover:bg-rose-100">Manage failed queued sales</button>
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="card p-3 sm:p-4">
            <h2 className="text-base font-semibold text-slate-900">Search Medicine</h2>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Medicine or generic name"
              className="input-field mt-3"
              autoComplete="off"
              enterKeyHint="search"
            />
            {debouncedQuery && searchResults.length === 0 && (
              <p className="mt-3 text-sm text-slate-500">
                {medicines.length === 0 ? 'Loading products...' : 'No products match your search.'}
              </p>
            )}
            {searchResults.length >= MAX_SEARCH_RESULTS && (
              <p className="mt-2 text-xs text-slate-500">Showing the first {MAX_SEARCH_RESULTS} matches. Type more to narrow down.</p>
            )}

            {searchResults.length > 0 && (
              <div className="mt-3 max-h-56 overflow-y-auto rounded-lg border border-slate-200">
                {searchResults.map((medicine) => {
                  const promotionPricing = getPromotionPricing(medicine)
                  const promo = promotionPricing.promotion
                  const stockBreakdown = getStockBreakdown(medicine)
                  const selectedBatchId = Number(selectedBatchByMedicineId[medicine.id] || 0) || null
                  const selectedRegularBatch = selectedBatchId
                    ? stockBreakdown.regularBatches.find((batch) => batch.id === selectedBatchId) ?? null
                    : null
                  const autoRegularBatch = stockBreakdown.regularBatches[0] ?? null
                  const regularBatch = selectedRegularBatch ?? autoRegularBatch
                  const regularKey = regularBatch ? `medicine-${medicine.id}-batch-${regularBatch.id}` : `medicine-${medicine.id}-regular`
                  const promoKey = stockBreakdown.promoBatchId ? `medicine-${medicine.id}-promo-${stockBreakdown.promoBatchId}` : null
                  const regularPrice = getBatchModePrice(regularBatch, medicine)
                  const regularSaleLabel = selectedRegularBatch
                    ? `Batch #${selectedRegularBatch.batch_number}`
                    : regularBatch
                      ? `Auto FEFO - Batch #${regularBatch.batch_number}`
                      : 'Regular'
                  return (
                    <div key={medicine.id} className="border-b border-slate-100 px-3 py-2.5 last:border-b-0">
                      <div className="mb-2 min-w-0">
                        <div className="flex items-center gap-2">
                          <div className="text-sm font-medium text-slate-900">{medicine.medicine_name}</div>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                            {priceMode.toUpperCase()}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {[getGenericDisplay(medicine), medicine.strength].filter(Boolean).join(' - ')}
                        </div>
                      </div>

                      <div className="space-y-2">
                        {canSelectBatch && stockBreakdown.regularBatches.length > 0 && (
                          <label className="block text-xs font-medium text-slate-600">
                            Batch selection
                            <select
                              value={selectedBatchByMedicineId[medicine.id] || ''}
                              onChange={(e) =>
                                setSelectedBatchByMedicineId((prev) => ({
                                  ...prev,
                                  [medicine.id]: e.target.value,
                                }))
                              }
                              className="input-field mt-1"
                            >
                              <option value="">Auto FEFO (oldest expiry)</option>
                              {stockBreakdown.regularBatches.map((batch) => (
                                <option key={batch.id} value={batch.id}>
                                  Batch #{batch.batch_number} | Exp {batch.expiry_date ? new Date(batch.expiry_date).toLocaleDateString('en-PH') : 'N/A'} | Qty {batch.quantity_remaining} | {formatCurrency(getBatchModePrice(batch, medicine))}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}

                        <button
                          type="button"
                          onClick={() => regularBatch && addToCart({ medicine, cartKey: regularKey, unitPrice: regularPrice, availableStock: regularBatch.quantity_remaining, batchId: regularBatch.id, saleLabel: regularSaleLabel })}
                          disabled={!regularBatch || stockBreakdown.regularStock <= 0}
                          className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-left hover:border-emerald-300 hover:bg-emerald-50/60 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-800">Regular</div>
                            <div className="text-xs text-slate-500">Regular stock: {stockBreakdown.regularStock}</div>
                            <div className="truncate text-[11px] font-medium text-slate-500">{regularSaleLabel}</div>
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="text-sm font-semibold text-emerald-700">{formatCurrency(regularPrice)}</div>
                            <div className="text-[11px] font-medium text-slate-500">Add to cart</div>
                          </div>
                        </button>

                        {promo && stockBreakdown.promoBatchId && promotionPricing.promoPrice !== null && (
                          <button
                            type="button"
                            onClick={() => addToCart({ medicine, cartKey: promoKey!, unitPrice: promotionPricing.promoPrice!, availableStock: stockBreakdown.promoStock, batchId: stockBreakdown.promoBatchId, promotion: promo, saleLabel: 'Promo' })}
                            disabled={stockBreakdown.promoStock <= 0}
                            className="flex w-full items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-left hover:border-emerald-400 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-emerald-800">Promo batch #{promo.batchNumber}</div>
                              <div className="text-xs text-emerald-700/80">{getPromotionLabel(promo)} · {stockBreakdown.promoStock} unit(s)</div>
                            </div>
                            <div className="text-right">
                              <div className="text-sm font-semibold text-emerald-800">{formatCurrency(promotionPricing.promoPrice!)}</div>
                              <div className="text-[11px] font-medium text-emerald-700">Add promo</div>
                            </div>
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {alerts.length > 0 && (
            <div className="card border-amber-200 bg-amber-50/70 p-3 sm:p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-amber-900">Alerts</h3>
                <button onClick={() => setAlerts([])} className="text-xs font-semibold text-amber-700 hover:text-amber-900">Clear</button>
              </div>
              <div className="mt-2 space-y-1">{alerts.map((a, i) => <p key={i} className="text-sm text-amber-800">{a}</p>)}</div>
            </div>
          )}

          <div className="card p-3 sm:p-4">
            <h2 className="text-base font-semibold text-slate-900">Cart</h2>
            {cart.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No items in cart.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {cart.map((item) => (
                  <div key={item.cart_key} className="flex flex-col gap-2 rounded-lg border border-slate-200 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">{item.medicine_name}</p>
                      <p className="text-xs text-slate-500">{item.strength}</p>
                      <p className="mt-1 text-xs text-slate-600">
                        {item.sale_label}: {formatCurrency(item.unit_price)} x {item.cart_quantity} = <span className="font-semibold text-emerald-700">{formatCurrency(item.unit_price * item.cart_quantity)}</span>
                      </p>
                      {item.discount_percent > 0 && (
                        <p className="mt-1 text-xs text-emerald-700">
                          Line discount: {item.discount_percent}% off from {formatCurrency(item.original_price)}
                        </p>
                      )}
                      {item.promotion && (
                        <p className="mt-1 text-xs text-emerald-700">
                          {item.promotion.name}: {getPromotionLabel(item.promotion)}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-2">
                        {item.discount_percent > 0 ? (
                          <button
                            type="button"
                            onClick={() => clearLineDiscount(item.cart_key)}
                            className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            Remove line discount
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => applyLineDiscount(item.cart_key, 20)}
                            className="rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100"
                          >
                            Apply 20% discount
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        value={editQty[item.cart_key] ?? String(item.cart_quantity)}
                        onChange={(e) => setEditQty((s) => ({ ...s, [item.cart_key]: e.target.value }))}
                        onBlur={() => {
                          const raw = editQty[item.cart_key]
                          if (raw === undefined) return
                          const parsed = Number(raw)
                          if (!raw || Number.isNaN(parsed)) {
                            // reset to existing quantity
                            setEditQty((s) => {
                              const copy = { ...s }
                              delete copy[item.cart_key]
                              return copy
                            })
                            return
                          }
                          updateQuantity(item.cart_key, parsed)
                          setEditQty((s) => {
                            const copy = { ...s }
                            delete copy[item.cart_key]
                            return copy
                          })
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            ;(e.target as HTMLInputElement).blur()
                          }
                        }}
                        min={1}
                        max={item.quantity_in_stock}
                        className="w-16 rounded-md border border-slate-300 px-2 py-1.5 text-center text-sm"
                      />
                      <button onClick={() => removeFromCart(item.cart_key)} className="rounded-md px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 hover:text-red-800">Remove</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="card p-3 sm:p-4">
            <h2 className="text-base font-semibold text-slate-900">Discount</h2>
            <div className="mt-3 space-y-2">
              <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700">
                <input type="radio" checked={discountType === 'none'} onChange={() => setDiscountType('none')} className="h-4 w-4" />
                No discount
              </label>
              <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700">
                <input type="radio" checked={discountType === 'senior'} onChange={() => setDiscountType('senior')} className="h-4 w-4" />
                Senior citizen (20%)
              </label>
              <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700">
                <input type="radio" checked={discountType === 'custom'} onChange={() => setDiscountType('custom')} className="h-4 w-4" />
                Custom
              </label>
              {discountType === 'custom' && (
                <input
                  type="number"
                  value={customDiscount}
                  onChange={(e) => setCustomDiscount(Number(e.target.value) || 0)}
                  min={0}
                  max={100}
                  placeholder="Discount %"
                  className="input-field"
                />
              )}
            </div>
          </div>

          <div className="card p-3 sm:p-4">
            <h2 className="text-base font-semibold text-slate-900">Payment</h2>
            {requiresCustomerName && (
              <div className="mt-3">
                <label className="mb-1 block text-sm font-medium text-slate-700">Customer Name *</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Customer or pharmacy name"
                  className="input-field"
                />
                <p className="mt-1 text-xs text-slate-500">Required for reseller and wholesaler sales.</p>
              </div>
            )}
            {hasPrescriptionItems && (
              <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/60 p-3">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-700">
                  Prescription
                </p>
                <label className="mt-2 block text-sm font-medium text-slate-700">
                  Prescription No. / Reference *
                  <input
                    type="text"
                    value={prescriptionReference}
                    onChange={(e) => setPrescriptionReference(e.target.value)}
                    placeholder="Rx number or reference"
                    className="input-field mt-1"
                  />
                </label>
                <label className="mt-2 block text-sm font-medium text-slate-700">
                  Patient Name *
                  <input
                    type="text"
                    value={prescriptionPatient}
                    onChange={(e) => setPrescriptionPatient(e.target.value)}
                    placeholder="Patient or customer name"
                    className="input-field mt-1"
                  />
                </label>
                <label className="mt-2 block text-sm font-medium text-slate-700">
                  Doctor / License
                  <input
                    type="text"
                    value={prescriptionDoctor}
                    onChange={(e) => setPrescriptionDoctor(e.target.value)}
                    placeholder="Optional"
                    className="input-field mt-1"
                  />
                </label>
              </div>
            )}
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="input-field mt-3">
              <option value="Cash">Cash</option>
              <option value="GCash">GCash</option>
            </select>
          </div>

          <div className="card border-emerald-200 bg-emerald-50/60 p-3 sm:p-4">
            <h2 className="text-base font-semibold text-slate-900">Summary</h2>
            <div className="mt-3 space-y-1 text-sm">
              <div className="flex justify-between text-slate-700"><span>Subtotal</span><span className="font-medium">{formatCurrency(subtotal)}</span></div>
              {discountAmount > 0 && <div className="flex justify-between text-emerald-700"><span>Discount</span><span className="font-medium">-{formatCurrency(discountAmount)}</span></div>}
              <div className="mt-2 flex justify-between border-t border-emerald-200 pt-2 text-base font-semibold text-emerald-800"><span>Total</span><span>{formatCurrency(finalTotal)}</span></div>
            </div>
            <button onClick={completeSale} disabled={cart.length === 0 || isProcessing} className="btn-success mt-4 w-full justify-center py-3 disabled:cursor-not-allowed disabled:opacity-60">{isProcessing ? 'Processing...' : 'Complete Sale'}</button>
          </div>
        </div>
      </div>

      <ErrorModal open={!!modalMessage} title={modalTitle || 'Notice'} message={modalMessage} onClose={() => setModalMessage(null)} />
      <FailedQueuedSales open={showFailedModal} onClose={() => setShowFailedModal(false)} onSynced={() => { void refreshQueueCount(); }} />
    </div>
  )
}

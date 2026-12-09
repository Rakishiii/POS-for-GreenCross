'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getStoredUser, type SessionUser } from '@/lib/session'
import ErrorModal from '@/app/components/ErrorModal'
import FailedQueuedSales from './FailedQueuedSales'
import { getPriceByMode, usePriceMode } from '@/lib/pricing'
import { formatCurrency, formatExpiry, getGenericDisplay, parseGenericNames } from '@/lib/format'
import { roleAtLeast } from '@/lib/roles'
import { maxSaleDiscountPercent, saleDiscountError, seniorPromoTopUp } from '@/lib/discounts'
import { fuzzyScore } from '@/lib/fuzzy-search'
import { variantLabel } from '@/lib/product-label'
import { startOfToday } from '@/lib/dates'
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
  dosage_form?: string | null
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
  /** Regular price of a percent/fixed promo line, for the Senior/PWD "whichever is bigger" rule. */
  regular_price?: number
  sale_label: string
  /** Added with "Earliest expiry first": more than this batch holds spills into the next batch. */
  auto?: boolean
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
  /** Units left only in expired batches: not sellable, should be pulled from the shelf. */
  expiredStock: number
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
  const searchInputRef = useRef<HTMLInputElement>(null)

  // On counter PCs, be ready to type (or scan) immediately. Phones skip this to avoid popping the keyboard.
  useEffect(() => {
    if (window.matchMedia('(min-width: 1024px)').matches) searchInputRef.current?.focus()
  }, [])
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [cart, setCart] = useState<CartItem[]>([])
  const [editQty, setEditQty] = useState<Record<string, string>>({})
  const [alerts, setAlerts] = useState<string[]>([])
  const [discountType, setDiscountType] = useState<'none' | 'senior' | 'custom'>('none')
  // Kept as typed text so "-" or an empty box don't jump to 0 while the cashier types.
  const [customDiscount, setCustomDiscount] = useState('0')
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
  const [amountReceived, setAmountReceived] = useState('')
  // "Exact" keeps the amount in step with the total until the cashier types an amount.
  const [amountIsExact, setAmountIsExact] = useState(false)
  // Shown when picking a whole-sale discount removed item "20% off" (one discount per sale).
  const [discountNote, setDiscountNote] = useState('')
  const [paymentReference, setPaymentReference] = useState('')
  const [seniorName, setSeniorName] = useState('')
  const [seniorId, setSeniorId] = useState('')
  const [selectedBatchByMedicineId, setSelectedBatchByMedicineId] = useState<Record<number, string>>({})

  const requiresCustomerName = priceMode !== 'srp'
  const canSelectBatch = roleAtLeast(currentUser?.role, 'Manager')
  // Prescription items only need the pharmacist to check the reseta; nothing is typed in.
  const prescriptionItemNames = Array.from(new Set(cart.filter((item) => item.requires_prescription).map((item) => item.medicine_name)))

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

  // Products from the server; the device copy when offline (it already has offline sales taken off).
  const loadMedicines = useCallback(async () => {
    try {
      const res = await fetch('/api/medicines', { cache: 'no-store' })
      if (!res.ok) throw new Error('Failed to load products')
      const data: Medicine[] = await res.json()
      setMedicines(data)
      void cacheMedicines(data as unknown as OfflineMedicine[]).catch(() => {})
    } catch {
      const cached = await getCachedMedicines().catch(() => [])
      setMedicines(cached as unknown as Medicine[])
    }
  }, [])

  // When the number of saved sales changes (one queued or sent), reload stock so the counts are right.
  const lastQueueCount = useRef<number | null>(null)
  const refreshQueueCount = useCallback(async () => {
    const count = await getQueuedSalesCount()
    setQueuedSalesCount(count)
    if (lastQueueCount.current !== null && lastQueueCount.current !== count) void loadMedicines()
    lastQueueCount.current = count
  }, [loadMedicines])

  // Load products once (server first, device cache when offline) and keep promotions fresh.
  useEffect(() => {
    setCurrentUser(getStoredUser())
    setIsOffline(!navigator.onLine)

    void loadMedicines()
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
      window.clearInterval(promoInterval)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener(OFFLINE_QUEUE_EVENT, onQueueEvent)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [loadMedicines, loadPromotions, refreshQueueCount])

  useEffect(() => {
    if (!requiresCustomerName) {
      setCustomerName('')
    }
  }, [requiresCustomerName])

  // Keep the sale in progress on this device, per user, so a reload or a menu click doesn't lose it.
  // shortcut: restored lines keep the price from when they were added; the server still re-checks stock and totals.
  const cartStorageKey = currentUser ? `pos-cart:${currentUser.id}` : null
  const cartRestored = useRef(false)
  useEffect(() => {
    if (!cartStorageKey || cartRestored.current) return
    cartRestored.current = true
    try {
      const saved = JSON.parse(window.localStorage.getItem(cartStorageKey) || 'null')
      if (saved && Array.isArray(saved.cart) && saved.cart.length > 0) {
        setCart(saved.cart)
        setDiscountType(saved.discountType ?? 'none')
        setCustomDiscount(saved.customDiscount ?? '0')
        setPaymentMethod(saved.paymentMethod ?? 'Cash')
        setCustomerName(saved.customerName ?? '')
        setPaymentReference(saved.paymentReference ?? '')
        setSeniorName(saved.seniorName ?? '')
        setSeniorId(saved.seniorId ?? '')
      }
    } catch {
      window.localStorage.removeItem(cartStorageKey)
    }
  }, [cartStorageKey])
  useEffect(() => {
    if (!cartStorageKey || !cartRestored.current) return
    if (cart.length === 0) window.localStorage.removeItem(cartStorageKey)
    else window.localStorage.setItem(cartStorageKey, JSON.stringify({ cart, discountType, customDiscount, paymentMethod, customerName, paymentReference, seniorName, seniorId }))
  }, [cart, cartStorageKey, customDiscount, customerName, discountType, paymentMethod, paymentReference, seniorId, seniorName])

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
        haystack: [medicine.medicine_name, medicine.generic_name, ...parseGenericNames(medicine.generic_names), medicine.dosage_form]
          .filter(Boolean)
          .join(' ')
          .toLowerCase(),
      })),
    [medicines]
  )

  const { searchResults, isFuzzyResult } = useMemo(() => {
    if (!debouncedQuery) return { searchResults: [] as Medicine[], isFuzzyResult: false }
    const results: Medicine[] = []
    for (const entry of searchIndex) {
      if (entry.haystack.includes(debouncedQuery)) {
        results.push(entry.medicine)
        if (results.length >= MAX_SEARCH_RESULTS) break
      }
    }
    if (results.length > 0 || debouncedQuery.length < 4) return { searchResults: results, isFuzzyResult: false }

    // Nothing spelled exactly like that: fall back to close spellings, fewest typos first.
    const close = searchIndex
      .map((entry) => ({ entry, score: fuzzyScore(debouncedQuery, entry.haystack.split(/\s+/)) }))
      .filter((match): match is { entry: IndexedMedicine; score: number } => match.score !== null)
      .sort((a, b) => a.score - b.score)
      .slice(0, MAX_SEARCH_RESULTS)
      .map((match) => match.entry.medicine)
    return { searchResults: close, isFuzzyResult: close.length > 0 }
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
    const today = startOfToday()
    const stockedBatches = (medicine.batches ?? []).filter((batch) => batch.is_active !== false && batch.quantity_remaining > 0)
    const isExpired = (batch: (typeof stockedBatches)[number]) => Boolean(batch.expiry_date && new Date(batch.expiry_date) < today)
    const activeBatches = stockedBatches
      .filter((batch) => !isExpired(batch))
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
      expiredStock: stockedBatches.filter(isExpired).reduce((sum, batch) => sum + batch.quantity_remaining, 0),
      promoStock: promoBatch?.quantity_remaining ?? 0,
      promoBatchId,
      regularBatches,
      promoBatch,
    }
  }, [promotionsMap])

  const clearStockAlerts = useCallback((name: string) => {
    setAlerts((prev) => prev.filter((message) => !message.includes(` of ${name} in stock`)))
  }, [])

  const noteStockLimit = useCallback((name: string, available: number) => {
    const message = `Only ${available} of ${name} in stock. Quantity set to ${available}.`
    setAlerts((prev) => (prev.includes(message) ? prev : [...prev, message]))
  }, [])

  // The regular (non-promo) way to sell a product: chosen batch, else earliest expiry.
  const getRegularOption = useCallback((medicine: Medicine) => {
    const stockBreakdown = getStockBreakdown(medicine)
    const selectedBatchId = Number(selectedBatchByMedicineId[medicine.id] || 0) || null
    const selectedRegularBatch = selectedBatchId
      ? stockBreakdown.regularBatches.find((batch) => batch.id === selectedBatchId) ?? null
      : null
    const regularBatch = selectedRegularBatch ?? stockBreakdown.regularBatches[0] ?? null
    return {
      stockBreakdown,
      regularBatch,
      regularKey: regularBatch ? `medicine-${medicine.id}-batch-${regularBatch.id}` : `medicine-${medicine.id}-regular`,
      regularPrice: getBatchModePrice(regularBatch, medicine),
      regularSaleLabel: selectedRegularBatch
        ? `Batch #${selectedRegularBatch.batch_number}`
        : regularBatch
          ? `Batch #${regularBatch.batch_number}, expires first`
          : 'Regular',
      outOfStock: !regularBatch || stockBreakdown.regularStock <= 0,
    }
  }, [getBatchModePrice, getStockBreakdown, selectedBatchByMedicineId])

  const addToCart = useCallback((payload: {
    medicine: Medicine
    cartKey: string
    unitPrice: number
    availableStock: number
    batchId?: number | null
    promotion?: AppliedPromotion | null
    regularPrice?: number
    saleLabel: string
    auto?: boolean
  }) => {
    const { medicine, cartKey, unitPrice, availableStock, batchId, promotion, regularPrice, saleLabel, auto } = payload
    const inCart = cart.find((p) => p.cart_key === cartKey)
    if (inCart && inCart.cart_quantity >= inCart.quantity_in_stock) noteStockLimit(medicine.medicine_name, inCart.quantity_in_stock)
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
        regular_price: regularPrice,
        sale_label: saleLabel,
        auto,
      }, ...prev]
    })
    // Ready for the next item: clear the search and put the cursor back.
    setSearchQuery('')
    setDebouncedQuery('')
    searchInputRef.current?.focus()
  }, [cart, noteStockLimit])

  const batchCartKey = (medicineId: number, batchId: number) => `medicine-${medicineId}-batch-${batchId}`

  // Regular add: the chosen batch, or (automatic) the earliest-expiring batch that still has room, then the next one.
  const addRegular = useCallback((medicine: Medicine) => {
    const option = getRegularOption(medicine)
    if (option.outOfStock || !option.regularBatch) return
    if (selectedBatchByMedicineId[medicine.id]) {
      addToCart({ medicine, cartKey: option.regularKey, unitPrice: option.regularPrice, availableStock: option.regularBatch.quantity_remaining, batchId: option.regularBatch.id, saleLabel: option.regularSaleLabel })
      return
    }
    const batch = option.stockBreakdown.regularBatches.find((entry) => (
      (cart.find((item) => item.cart_key === batchCartKey(medicine.id, entry.id))?.cart_quantity ?? 0) < entry.quantity_remaining
    ))
    if (!batch) {
      noteStockLimit(medicine.medicine_name, option.stockBreakdown.regularStock)
      return
    }
    addToCart({ medicine, cartKey: batchCartKey(medicine.id, batch.id), unitPrice: getBatchModePrice(batch, medicine), availableStock: batch.quantity_remaining, batchId: batch.id, saleLabel: `Batch #${batch.batch_number}, expires first`, auto: true })
  }, [addToCart, cart, getBatchModePrice, getRegularOption, noteStockLimit, selectedBatchByMedicineId])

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
    const item = cart.find((p) => p.cart_key === cartKey)
    const medicine = item?.auto && qty > item.quantity_in_stock ? medicines.find((entry) => entry.id === item.id) : undefined
    if (item && medicine) {
      // Automatic line: fill this batch, then put the rest on the next-expiring batches.
      const { regularBatches, regularStock } = getStockBreakdown(medicine)
      let extra = qty - item.quantity_in_stock
      let next = cart.map((p) => (p.cart_key === cartKey ? { ...p, cart_quantity: p.quantity_in_stock } : p))
      for (const batch of regularBatches) {
        if (extra <= 0) break
        const key = batchCartKey(medicine.id, batch.id)
        const line = next.find((p) => p.cart_key === key)
        const room = batch.quantity_remaining - (line?.cart_quantity ?? 0)
        if (room <= 0) continue
        const take = Math.min(room, extra)
        extra -= take
        next = line
          ? next.map((p) => (p.cart_key === key ? { ...p, cart_quantity: p.cart_quantity + take } : p))
          : [...next, { ...medicine, cart_key: key, cart_quantity: take, quantity_in_stock: batch.quantity_remaining, unit_price: getBatchModePrice(batch, medicine), original_price: getBatchModePrice(batch, medicine), discount_percent: 0, batch_id: batch.id, promotion_id: null, sale_label: `Batch #${batch.batch_number}, expires first`, auto: true }]
      }
      if (extra > 0) noteStockLimit(medicine.medicine_name, regularStock)
      else clearStockAlerts(medicine.medicine_name)
      setCart(next)
      return
    }
    if (item && qty > item.quantity_in_stock) noteStockLimit(item.medicine_name, item.quantity_in_stock)
    else if (item) clearStockAlerts(item.medicine_name)
    setCart((prev) => prev.map((p) => (p.cart_key === cartKey ? { ...p, cart_quantity: Math.max(1, Math.min(qty, p.quantity_in_stock)) } : p)))
  }, [cart, clearStockAlerts, getBatchModePrice, getStockBreakdown, medicines, noteStockLimit])

  const removeFromCart = useCallback((cartKey: string) => {
    const item = cart.find((p) => p.cart_key === cartKey)
    if (item) clearStockAlerts(item.medicine_name)
    setCart((prev) => prev.filter((p) => p.cart_key !== cartKey))
  }, [cart, clearStockAlerts])

  const { subtotal, discountableSubtotal, promoTopUp, discountAmount, finalTotal } = useMemo(() => {
    const subtotal = cart.reduce((s, it) => s + it.unit_price * it.cart_quantity, 0)
    // Promo items keep their promo price; a whole-sale discount only applies to the other items.
    const discountableSubtotal = cart.reduce((s, it) => (it.promotion ? s : s + it.unit_price * it.cart_quantity), 0)
    // Senior/PWD: a promo item gets 20% off its regular price instead when that is the bigger discount.
    const promoTopUp = discountType === 'senior'
      ? seniorPromoTopUp(cart.filter((it) => it.promotion && it.regular_price).map((it) => ({ price: it.unit_price, quantity: it.cart_quantity, regularPrice: it.regular_price! })))
      : 0
    let discountAmount = 0
    if (discountType === 'senior') discountAmount = discountableSubtotal * 0.2 + promoTopUp
    if (discountType === 'custom') discountAmount = (Math.min(100, Math.max(0, Number(customDiscount) || 0)) / 100) * discountableSubtotal
    return { subtotal, discountableSubtotal, promoTopUp, discountAmount, finalTotal: Math.max(0, subtotal - discountAmount) }
  }, [cart, customDiscount, discountType])
  const hasPromoItems = cart.some((item) => item.promotion)

  // Managers may type up to 100, but the sale must stay above ₱0, so the hint says 99.
  const maxDiscountPercent = Math.min(99, maxSaleDiscountPercent(currentUser?.role))
  const discountError = useMemo(() => {
    if (cart.length === 0) return null
    if (discountType === 'custom') {
      const percent = Number(customDiscount)
      if (customDiscount.trim() === '' || !Number.isFinite(percent) || percent < 1 || percent > 99) {
        return 'Enter a percent from 1 to 99.'
      }
    }
    if (discountType !== 'none' && discountableSubtotal <= 0 && promoTopUp <= 0) {
      return discountType === 'senior' ? 'The promo price is already more than 20% off.' : 'Promo items cannot get another discount.'
    }
    return saleDiscountError(subtotal, discountableSubtotal, discountAmount, finalTotal, currentUser?.role, promoTopUp)
  }, [cart.length, currentUser?.role, customDiscount, discountAmount, discountType, discountableSubtotal, finalTotal, promoTopUp, subtotal])
  // While the discount is not allowed, show the price without it (Complete sale is disabled anyway).
  const shownDiscount = discountError ? 0 : discountAmount
  const shownTotal = Math.max(0, subtotal - shownDiscount)

  useEffect(() => {
    if (amountIsExact) setAmountReceived(finalTotal.toFixed(2))
  }, [amountIsExact, finalTotal])

  // What still has to be filled in before the sale can be completed.
  const paymentError = useMemo(() => {
    if (cart.length === 0) return null
    if (discountType === 'senior' && (!seniorName.trim() || !seniorId.trim())) {
      return 'Enter the Senior/PWD customer name and ID number.'
    }
    if (paymentMethod === 'Cash') {
      const received = Number(amountReceived)
      if (amountReceived.trim() === '' || !Number.isFinite(received)) return 'Enter the amount received.'
      if (received < finalTotal - 0.005) return 'Amount received is less than the total.'
    }
    if (paymentMethod === 'GCash' && !paymentReference.trim()) return 'Enter the GCash reference no.'
    return null
  }, [amountReceived, cart.length, discountType, finalTotal, paymentMethod, paymentReference, seniorId, seniorName])

  const chooseDiscountType = useCallback((value: 'none' | 'senior' | 'custom') => {
    setDiscountType(value)
    setDiscountNote('')
    // One discount per sale: a whole-sale discount (Senior/PWD or Other %) drops any item "20% off".
    if (value !== 'none') {
      if (cart.some((item) => item.discount_percent > 0)) setDiscountNote('Item discounts removed: only one discount per sale.')
      setCart((prev) => prev.map((item) => (
        item.discount_percent > 0 ? { ...item, unit_price: item.original_price || item.unit_price, discount_percent: 0 } : item
      )))
    }
  }, [cart])

  const resetAfterQueuedSale = useCallback(() => {
    setCart([])
    setAlerts([])
    setDiscountType('none')
    setCustomDiscount('0')
    setAmountReceived('')
    setAmountIsExact(false)
    setDiscountNote('')
    setPaymentReference('')
    setSeniorName('')
    setSeniorId('')
  }, [])

  const queueSaleForLater = useCallback(
    async (saleData: SalePayload, clientId: string) => {
      await enqueueSale(saleData, clientId)
      await applySaleToMedicineCache(saleData)
      await refreshQueueCount()
      resetAfterQueuedSale()
      setIsProcessing(false)
      // No provisional receipt: it would carry a temporary number that differs from the real receipt number.
      setModalTitle('Sale saved on this device')
      setModalMessage('No connection, so no receipt number yet. The sale is sent automatically when the connection returns. Then print the receipt from Sales history if the customer needs one.')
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

    if (discountError) {
      setModalTitle('Check the discount')
      setModalMessage(discountError)
      return
    }

    if (paymentError) {
      setModalTitle('Payment details needed')
      setModalMessage(paymentError)
      return
    }

    if (requiresCustomerName && !customerName.trim()) {
      setModalTitle('Customer name required')
      setModalMessage('Please enter the reseller or wholesaler customer name before completing this sale.')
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
      amount_received: paymentMethod === 'Cash' ? Number(amountReceived) : null,
      payment_reference: paymentMethod === 'GCash' ? paymentReference.trim() : null,
      discount_type: discountType === 'none' ? null : discountType,
      senior_pwd_name: discountType === 'senior' ? seniorName.trim() : null,
      senior_pwd_id: discountType === 'senior' ? seniorId.trim() : null,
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
        if (cartStorageKey) window.localStorage.removeItem(cartStorageKey)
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

  const itemCount = cart.reduce((sum, item) => sum + item.cart_quantity, 0)
  const commitQty = (key: string, fallback: number) => {
    const raw = editQty[key]
    setEditQty((current) => {
      const copy = { ...current }
      delete copy[key]
      return copy
    })
    if (raw === undefined) return
    const parsed = Number(raw)
    if (raw && !Number.isNaN(parsed)) updateQuantity(key, parsed)
    else updateQuantity(key, fallback)
  }

  return (
    <div className="pb-24 lg:pb-0">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h1>Point of Sale</h1>
        {priceMode !== 'srp' && (
          <p className="rounded bg-amber-100 px-2 py-1 text-sm font-bold text-amber-900">
            Selling at {priceMode === 'reseller' ? 'reseller' : 'wholesaler'} prices
          </p>
        )}
      </div>

      {(isOffline || queuedSalesCount > 0) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900">
          <p className="font-bold">
            {isOffline
              ? 'No connection to the server. Sales are saved on this device and sent when it reconnects.'
              : `${queuedSalesCount} saved ${queuedSalesCount === 1 ? 'sale is' : 'sales are'} waiting to be sent.`}
          </p>
          <button onClick={() => setShowFailedModal(true)} className="text-sm font-bold underline underline-offset-4">
            View saved sales
          </button>
        </div>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-label="Find products" className="space-y-3">
          <label className="block">
            <span className="sr-only">Search products</span>
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                // Enter (or a barcode scanner) adds the product when exactly one matches what was typed.
                const query = searchQuery.trim().toLowerCase()
                const matches = query ? searchIndex.filter((entry) => entry.haystack.includes(query)) : []
                if (matches.length !== 1) return
                const medicine = matches[0].medicine
                addRegular(medicine)
              }}
              placeholder="Search by brand or generic name"
              className="input-field py-3 text-lg"
              autoComplete="off"
              enterKeyHint="search"
            />
          </label>

          {!debouncedQuery && (
            <p className="text-sm text-slate-500">
              {medicines.length === 0 ? 'Loading products...' : `Type to search ${medicines.length} products.`}
            </p>
          )}
          {debouncedQuery && searchResults.length === 0 && (
            <p className="text-sm text-slate-600">
              {medicines.length === 0 ? 'Loading products...' : `No product matches "${debouncedQuery}".`}
            </p>
          )}

          {isFuzzyResult && (
            <p className="text-sm text-slate-600">No exact match for &quot;{debouncedQuery}&quot;. Showing close spellings.</p>
          )}
          {searchResults.length > 0 && (
            <ul className="card divide-y divide-slate-200 lg:max-h-[62vh] lg:overflow-y-auto">
              {searchResults.map((medicine) => {
                const promotionPricing = getPromotionPricing(medicine)
                const promo = promotionPricing.promotion
                const { stockBreakdown, regularBatch, regularKey, regularPrice, regularSaleLabel, outOfStock } = getRegularOption(medicine)
                const promoKey = stockBreakdown.promoBatchId ? `medicine-${medicine.id}-promo-${stockBreakdown.promoBatchId}` : null
                const details = [getGenericDisplay(medicine), variantLabel(medicine)].filter(Boolean).join(', ')
                const regularInCart = cart
                  .filter((item) => item.id === medicine.id && !item.promotion)
                  .reduce((sum, item) => sum + item.cart_quantity, 0)
                const promoInCart = cart
                  .filter((item) => item.cart_key === promoKey)
                  .reduce((sum, item) => sum + item.cart_quantity, 0)

                return (
                  <li key={medicine.id} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900">
                          {medicine.medicine_name}
                          {medicine.requires_prescription && (
                            <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 align-middle text-xs font-bold text-amber-900" title="Prescription required">Rx</span>
                          )}
                        </p>
                        {details && <p className="text-sm text-slate-600">{details}</p>}
                        <p className={`mt-0.5 text-sm ${outOfStock && stockBreakdown.promoStock <= 0 ? 'font-bold text-red-700' : 'text-slate-500'}`}>
                          {outOfStock
                            ? stockBreakdown.promoStock > 0
                              ? `Only promo stock left (${Math.max(0, stockBreakdown.promoStock - promoInCart)})`
                              : stockBreakdown.expiredStock > 0
                                ? 'Expired – pull from shelf'
                                : 'Out of stock'
                            : regularInCart > 0
                              ? `${Math.max(0, stockBreakdown.regularStock - regularInCart)} left (${regularInCart} in cart)`
                              : `${stockBreakdown.regularStock} in stock`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => addRegular(medicine)}
                        disabled={outOfStock}
                        className="btn-secondary shrink-0 border-brand-600 px-3 text-brand-800 hover:bg-brand-50"
                        aria-label={`Add ${medicine.medicine_name} at ${formatCurrency(regularPrice)}`}
                      >
                        Add {formatCurrency(regularPrice)}
                      </button>
                    </div>

                    {canSelectBatch && stockBreakdown.regularBatches.length > 1 && (
                      <label className="mt-2 flex items-center gap-2 text-sm text-slate-600">
                        Batch
                        <select
                          value={selectedBatchByMedicineId[medicine.id] || ''}
                          onChange={(e) => setSelectedBatchByMedicineId((prev) => ({ ...prev, [medicine.id]: e.target.value }))}
                          className="input-field py-1 text-sm"
                        >
                          <option value="">Earliest expiry first (automatic)</option>
                          {stockBreakdown.regularBatches.map((batch) => (
                            <option key={batch.id} value={batch.id}>
                              #{batch.batch_number}, expires {batch.expiry_date ? formatExpiry(batch.expiry_date) : 'n/a'}, {batch.quantity_remaining} left, {formatCurrency(getBatchModePrice(batch, medicine))}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    {promo && stockBreakdown.promoBatchId && promotionPricing.promoPrice !== null && (
                      <div className="mt-2 flex items-center justify-between gap-3 rounded-md bg-brand-50 px-3 py-2">
                        <p className="min-w-0 text-sm text-brand-900">
                          <span className="font-bold">{getPromotionLabel(promo)}</span> on batch #{promo.batchNumber}, {Math.max(0, stockBreakdown.promoStock - promoInCart)} left
                        </p>
                        <button
                          type="button"
                          onClick={() => addToCart({ medicine, cartKey: promoKey!, unitPrice: promotionPricing.promoPrice!, availableStock: stockBreakdown.promoStock, batchId: stockBreakdown.promoBatchId, promotion: promo, regularPrice: promo.type === 'percent' || promo.type === 'fixed' ? promotionPricing.basePrice : undefined, saleLabel: 'Promo' })}
                          disabled={stockBreakdown.promoStock <= 0}
                          className="btn-primary shrink-0 px-3"
                        >
                          Add promo {formatCurrency(promotionPricing.promoPrice!)}
                        </button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
          {searchResults.length >= MAX_SEARCH_RESULTS && (
            <p className="text-sm text-slate-500">Showing the first {MAX_SEARCH_RESULTS} matches. Type more of the name to narrow it down.</p>
          )}

          {alerts.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3" role="status">
              <div className="flex items-center justify-between gap-3">
                <p className="font-bold text-amber-900">Check before selling</p>
                <button onClick={() => setAlerts([])} className="text-sm font-bold text-amber-800 underline underline-offset-4">
                  Dismiss
                </button>
              </div>
              <ul className="mt-1 space-y-0.5 text-sm text-amber-900">
                {alerts.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section id="ticket" aria-label="Current sale" className="card lg:sticky lg:top-6">
          <div className="flex items-baseline justify-between border-b border-slate-200 px-4 py-3">
            <h2>Current sale</h2>
            <span className="text-sm text-slate-500">
              {itemCount} {itemCount === 1 ? 'item' : 'items'}
            </span>
          </div>

          {cart.length === 0 ? (
            <p className="px-4 py-8 text-center text-slate-500">Search for a product and add it here.</p>
          ) : (
            <ul className="divide-y divide-slate-200 lg:max-h-[40vh] lg:overflow-y-auto">
              {cart.map((item) => (
                <li key={item.cart_key} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900">{item.medicine_name}</p>
                      <p className="text-sm text-slate-500">
                        {[getGenericDisplay(item), variantLabel(item), item.sale_label].filter(Boolean).join(', ')}
                      </p>
                    </div>
                    <p className="shrink-0 font-bold">{formatCurrency(item.unit_price * item.cart_quantity)}</p>
                  </div>
                  {item.promotion && <p className="mt-1 text-sm text-brand-800">{getPromotionLabel(item.promotion)}</p>}
                  {item.discount_percent > 0 && (
                    <p className="mt-1 text-sm text-brand-800">
                      {item.discount_percent}% off {formatCurrency(item.original_price)}
                    </p>
                  )}
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="flex items-center">
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.cart_key, item.cart_quantity - 1)}
                        disabled={item.cart_quantity <= 1}
                        className="h-9 w-9 rounded-l-md border border-slate-300 text-lg font-bold hover:bg-slate-50 disabled:opacity-40"
                        aria-label={`One less ${item.medicine_name}`}
                      >
                        −
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={editQty[item.cart_key] ?? String(item.cart_quantity)}
                        onChange={(e) => setEditQty((current) => ({ ...current, [item.cart_key]: e.target.value }))}
                        onBlur={() => commitQty(item.cart_key, item.cart_quantity)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                        }}
                        min={1}
                        max={item.quantity_in_stock}
                        className="h-9 w-14 border-y border-slate-300 text-center font-bold [appearance:textfield] focus:outline-none focus:ring-2 focus:ring-brand-600/30 [&::-webkit-inner-spin-button]:appearance-none"
                        aria-label={`Quantity of ${item.medicine_name}`}
                      />
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.cart_key, item.cart_quantity + 1)}
                        disabled={!item.auto && item.cart_quantity >= item.quantity_in_stock}
                        className="h-9 w-9 rounded-r-md border border-slate-300 text-lg font-bold hover:bg-slate-50 disabled:opacity-40"
                        aria-label={`One more ${item.medicine_name}`}
                      >
                        +
                      </button>
                      <span className="ml-2 text-sm text-slate-500">× {formatCurrency(item.unit_price)}</span>
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => (item.discount_percent > 0 ? clearLineDiscount(item.cart_key) : applyLineDiscount(item.cart_key, 20))}
                        disabled={(discountType !== 'none' || Boolean(item.promotion)) && item.discount_percent === 0}
                        title={item.promotion ? 'Promo price already applies' : discountType !== 'none' ? 'A whole-sale discount already applies' : undefined}
                        className="rounded px-2 py-1 text-sm font-bold text-brand-800 hover:bg-brand-50 disabled:opacity-40"
                      >
                        {item.discount_percent > 0 ? 'Undo 20%' : '20% off'}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeFromCart(item.cart_key)}
                        className="rounded px-2 py-1 text-sm font-bold text-red-700 hover:bg-red-50"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="space-y-4 border-t border-slate-200 px-4 py-4">
            <fieldset>
              <legend className="mb-1.5 text-sm font-bold text-slate-700">Discount on whole sale</legend>
              <div className="grid grid-cols-3 gap-1.5">
                {([['none', 'None'], ['senior', 'Senior / PWD 20%'], ['custom', 'Other %']] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={discountType === value}
                    onClick={() => chooseDiscountType(value)}
                    className={`rounded-md px-3 py-2 text-sm font-bold transition-colors ${discountType === value ? 'bg-brand-700 text-white' : 'bg-white text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {discountType === 'custom' && (
                <label className="mt-2 flex items-center gap-2 text-sm">
                  Percent off
                  <input
                    type="number"
                    inputMode="decimal"
                    value={customDiscount}
                    onChange={(e) => setCustomDiscount(e.target.value)}
                    min={0}
                    max={maxDiscountPercent}
                    aria-invalid={discountError !== null}
                    aria-describedby="discount-error"
                    className="input-field w-24"
                  />
                  <span className="text-slate-500">max {maxDiscountPercent}%</span>
                </label>
              )}
              {discountType === 'senior' && (
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <label htmlFor="senior-name" className="block text-sm font-semibold text-slate-700">
                    Customer name (required)
                    <input id="senior-name" type="text" value={seniorName} onChange={(e) => setSeniorName(e.target.value)} className="input-field mt-1 font-normal" />
                  </label>
                  <label htmlFor="senior-id" className="block text-sm font-semibold text-slate-700">
                    Senior/PWD ID no. (required)
                    <input id="senior-id" type="text" value={seniorId} onChange={(e) => setSeniorId(e.target.value)} className="input-field mt-1 font-normal" />
                  </label>
                </div>
              )}
              {discountType !== 'none' && hasPromoItems && !discountError && (
                <p className="mt-2 text-sm text-slate-600">{discountType === 'senior'
                  ? 'Promo items get the promo or 20% off, whichever is bigger, never both.'
                  : 'Promo items keep their promo price. This discount applies to the other items only.'}</p>
              )}
              {discountNote && discountType !== 'none' && <p className="mt-2 text-sm text-slate-600">{discountNote}</p>}
              {discountError && (
                <p id="discount-error" role="alert" className="mt-2 text-sm font-semibold text-red-700">{discountError}</p>
              )}
            </fieldset>

            <fieldset>
              <legend className="mb-1.5 text-sm font-bold text-slate-700">Payment</legend>
              <div className="grid grid-cols-2 gap-1.5">
                {['Cash', 'GCash'].map((method) => (
                  <button
                    key={method}
                    type="button"
                    aria-pressed={paymentMethod === method}
                    onClick={() => setPaymentMethod(method)}
                    className={`rounded-md px-3 py-2 text-sm font-bold transition-colors ${paymentMethod === method ? 'bg-brand-700 text-white' : 'bg-white text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50'}`}
                  >
                    {method}
                  </button>
                ))}
              </div>
              {paymentMethod === 'Cash' && (
                <div className="mt-2">
                  <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                    Amount received
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.01"
                      value={amountReceived}
                      onChange={(e) => { setAmountReceived(e.target.value); setAmountIsExact(false) }}
                      className="input-field w-32 font-normal"
                    />
                    <button type="button" onClick={() => { setAmountReceived(finalTotal.toFixed(2)); setAmountIsExact(true) }} className="text-sm font-bold text-brand-800 underline underline-offset-4">
                      Exact
                    </button>
                  </label>
                  {amountReceived.trim() !== '' && Number.isFinite(Number(amountReceived)) && (
                    Number(amountReceived) >= finalTotal - 0.005 ? (
                      <p className="mt-1 text-sm font-bold text-emerald-700">Change: {formatCurrency(Number(amountReceived) - finalTotal)}</p>
                    ) : (
                      <p className="mt-1 text-sm font-bold text-red-700">Short by {formatCurrency(finalTotal - Number(amountReceived))}</p>
                    )
                  )}
                </div>
              )}
              {paymentMethod === 'GCash' && (
                <label className="mt-2 block text-sm font-semibold text-slate-700">
                  GCash reference no. (required)
                  <input
                    type="text"
                    inputMode="numeric"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    className="input-field mt-1 font-normal"
                  />
                </label>
              )}
            </fieldset>

            {requiresCustomerName && (
              <label className="block text-sm font-bold text-slate-700">
                Customer or pharmacy name (required)
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="input-field mt-1 font-normal"
                />
              </label>
            )}

            {paymentError && (
              <p role="status" className="text-sm font-semibold text-amber-800">{paymentError}</p>
            )}

            {prescriptionItemNames.length > 0 && (
              <p role="note" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <span className="font-bold">Check the reseta</span> for {prescriptionItemNames.join(', ')}.
              </p>
            )}
          </div>

          <div className="border-t border-slate-200 px-4 py-4">
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between text-slate-600">
                <dt>Subtotal</dt>
                <dd>{formatCurrency(subtotal)}</dd>
              </div>
              {shownDiscount > 0 && (
                <div className="flex justify-between text-brand-800">
                  <dt>Discount</dt>
                  <dd>−{formatCurrency(shownDiscount)}</dd>
                </div>
              )}
            </dl>
            <div className="mt-2 flex items-end justify-between gap-3">
              <span className="font-bold text-slate-700">Total</span>
              <span className="text-[2.75rem] font-bold leading-none text-ink">{formatCurrency(shownTotal)}</span>
            </div>
            <button
              onClick={completeSale}
              disabled={cart.length === 0 || isProcessing || discountError !== null || paymentError !== null}
              className="btn-primary mt-4 hidden w-full py-3 text-base lg:flex"
            >
              {isProcessing ? 'Saving sale...' : `Complete sale, ${paymentMethod}`}
            </button>
          </div>
        </section>
      </div>

      {/* Phones: the total and checkout stay reachable while scrolling the product list. */}
      <div className="no-print fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-3 lg:hidden">
        <a href="#ticket" className="min-w-0">
          <span className="block text-sm text-slate-600">
            {itemCount} {itemCount === 1 ? 'item' : 'items'}, {paymentMethod}
          </span>
          <span className="block text-2xl font-bold leading-tight text-ink">{formatCurrency(shownTotal)}</span>
        </a>
        <button onClick={completeSale} disabled={cart.length === 0 || isProcessing || discountError !== null || paymentError !== null} className="btn-primary px-5 py-3 text-base">
          {isProcessing ? 'Saving...' : 'Complete sale'}
        </button>
      </div>

      <ErrorModal open={!!modalMessage} title={modalTitle || 'Notice'} message={modalMessage} onClose={() => setModalMessage(null)} />
      <FailedQueuedSales
        open={showFailedModal}
        onClose={() => setShowFailedModal(false)}
        onSynced={() => { void refreshQueueCount(); }}
        currentUserId={currentUser?.id}
        canDelete={currentUser?.role === 'Admin'}
        medicineNames={new Map(medicines.map((medicine) => [medicine.id, `${medicine.medicine_name} ${variantLabel(medicine)}`.trim()]))}
      />
    </div>
  )
}

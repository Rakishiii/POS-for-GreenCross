'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  OFFLINE_QUEUE_EVENT,
  applySaleToMedicineCache,
  cacheMedicines,
  enqueueSale,
  getQueuedSalesCount,
  type SalePayload,
  searchCachedMedicines,
  syncQueuedSales,
} from '@/lib/offline-pos'

type Medicine = {
  id: number
  medicine_name: string
  generic_name: string
  dosage_form: string
  strength: string
  selling_price: number
  quantity_in_stock: number
  expiry_date: string
  reorder_level: number
  requires_prescription: boolean
}

type CartItem = Medicine & {
  cart_quantity: number
}

export default function POSPage() {
  const router = useRouter()
  const syncInProgressRef = useRef(false)

  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<Medicine[]>([])
  const [cart, setCart] = useState<CartItem[]>([])
  const [discountType, setDiscountType] = useState<'none' | 'senior' | 'custom'>('none')
  const [customDiscount, setCustomDiscount] = useState(0)
  const [paymentMethod, setPaymentMethod] = useState('Cash')
  const [alerts, setAlerts] = useState<string[]>([])
  const [isProcessing, setIsProcessing] = useState(false)
  const [showPharmacistModal, setShowPharmacistModal] = useState(false)
  const [pharmacistName, setPharmacistName] = useState('')
  const [isOffline, setIsOffline] = useState(false)
  const [queuedSalesCount, setQueuedSalesCount] = useState(0)
  const [isSyncingQueuedSales, setIsSyncingQueuedSales] = useState(false)

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value)

  const refreshQueueCount = useCallback(async () => {
    const count = await getQueuedSalesCount()
    setQueuedSalesCount(count)
  }, [])

  const primeMedicineCache = useCallback(async () => {
    if (typeof window === 'undefined' || !window.navigator.onLine) return

    try {
      const response = await fetch('/api/medicines')
      if (!response.ok) return
      const medicines = (await response.json()) as Medicine[]
      await cacheMedicines(medicines)
    } catch {
      // No-op. We fallback to whatever is already cached.
    }
  }, [])

  const syncQueuedSalesNow = useCallback(async () => {
    if (typeof window === 'undefined' || !window.navigator.onLine || syncInProgressRef.current) {
      return
    }

    syncInProgressRef.current = true
    setIsSyncingQueuedSales(true)

    try {
      const result = await syncQueuedSales()
      setQueuedSalesCount(result.remaining)
      if (result.synced > 0) {
        router.refresh()
      }
    } finally {
      setIsSyncingQueuedSales(false)
      syncInProgressRef.current = false
    }
  }, [router])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const handleOnline = async () => {
      setIsOffline(false)
      await primeMedicineCache()
      await syncQueuedSalesNow()
      await refreshQueueCount()
    }

    const handleOffline = () => {
      setIsOffline(true)
    }

    const handleQueueUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<{ count?: number }>
      if (typeof customEvent.detail?.count === 'number') {
        setQueuedSalesCount(customEvent.detail.count)
      } else {
        void refreshQueueCount()
      }
    }

    setIsOffline(!window.navigator.onLine)
    void refreshQueueCount()
    if (window.navigator.onLine) {
      void primeMedicineCache()
      void syncQueuedSalesNow()
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    window.addEventListener(OFFLINE_QUEUE_EVENT, handleQueueUpdated as EventListener)

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener(OFFLINE_QUEUE_EVENT, handleQueueUpdated as EventListener)
    }
  }, [primeMedicineCache, refreshQueueCount, syncQueuedSalesNow])

  async function handleSearch(query: string) {
    if (!query.trim()) {
      setSearchResults([])
      return
    }

    if (typeof window !== 'undefined' && !window.navigator.onLine) {
      const cachedResults = await searchCachedMedicines(query)
      setSearchResults(cachedResults)
      return
    }

    try {
      const response = await fetch(`/api/medicines/search?q=${encodeURIComponent(query)}`)
      if (!response.ok) throw new Error('Search request failed')
      const data = (await response.json()) as Medicine[]
      setSearchResults(data)
      await cacheMedicines(data)
    } catch {
      const cachedResults = await searchCachedMedicines(query)
      setSearchResults(cachedResults)
    }
  }

  function addToCart(medicine: Medicine) {
    const now = new Date()
    const expiryDate = new Date(medicine.expiry_date)

    if (expiryDate < now) {
      alert('This medicine has expired and cannot be sold.')
      return
    }

    const existingItem = cart.find((item) => item.id === medicine.id)
    const currentQty = existingItem ? existingItem.cart_quantity : 0

    if (currentQty >= medicine.quantity_in_stock) {
      alert('Insufficient stock.')
      return
    }

    const newAlerts: string[] = []
    if (medicine.requires_prescription) {
      newAlerts.push(`${medicine.medicine_name} requires a prescription.`)
    }
    if (medicine.quantity_in_stock <= medicine.reorder_level) {
      newAlerts.push(`${medicine.medicine_name} is low in stock.`)
    }

    setAlerts((previous) => [...previous, ...newAlerts])

    setCart((previousCart) => {
      const found = previousCart.find((item) => item.id === medicine.id)
      if (found) {
        return previousCart.map((item) =>
          item.id === medicine.id
            ? { ...item, cart_quantity: item.cart_quantity + 1 }
            : item
        )
      }
      return [...previousCart, { ...medicine, cart_quantity: 1 }]
    })

    setSearchQuery('')
    setSearchResults([])
  }

  function updateQuantity(id: number, quantity: number) {
    const item = cart.find((entry) => entry.id === id)
    if (!item) return

    if (!Number.isFinite(quantity)) return

    if (quantity > item.quantity_in_stock) {
      alert('Quantity exceeds stock.')
      return
    }

    if (quantity <= 0) {
      removeFromCart(id)
      return
    }

    setCart((previous) =>
      previous.map((entry) => (entry.id === id ? { ...entry, cart_quantity: quantity } : entry))
    )
  }

  function removeFromCart(id: number) {
    setCart((previous) => previous.filter((item) => item.id !== id))
  }

  function calculateTotal() {
    const subtotal = cart.reduce((sum, item) => sum + item.selling_price * item.cart_quantity, 0)
    let discountAmount = 0

    if (discountType === 'senior') {
      discountAmount = subtotal * 0.2
    } else if (discountType === 'custom') {
      discountAmount = subtotal * (customDiscount / 100)
    }

    const finalTotal = subtotal - discountAmount
    return { subtotal, discountAmount, finalTotal }
  }

  async function completeSale() {
    if (cart.length === 0) {
      alert('Cart is empty.')
      return
    }

    setShowPharmacistModal(true)
  }

  const resetAfterQueuedSale = useCallback(() => {
    setCart([])
    setAlerts([])
    setDiscountType('none')
    setCustomDiscount(0)
    setShowPharmacistModal(false)
    setPharmacistName('')
  }, [])

  const queueSaleForLater = useCallback(
    async (saleData: SalePayload) => {
      await enqueueSale(saleData)
      await applySaleToMedicineCache(saleData)
      await refreshQueueCount()

      resetAfterQueuedSale()
      setIsProcessing(false)
      alert(
        'You are offline. This sale was saved locally and will sync automatically once the connection returns.'
      )
    },
    [refreshQueueCount, resetAfterQueuedSale]
  )

  async function confirmSale() {
    if (!pharmacistName.trim()) {
      alert('Please enter pharmacist name')
      return
    }

    setIsProcessing(true)
    const { subtotal, discountAmount, finalTotal } = calculateTotal()

    const saleData: SalePayload = {
      total_amount: subtotal,
      discount_amount: discountAmount,
      final_amount: finalTotal,
      payment_method: paymentMethod,
      pharmacist_name: pharmacistName,
      items: cart.map((item) => ({
        medicine_id: item.id,
        quantity: item.cart_quantity,
        price: item.selling_price,
      })),
    }

    if (typeof window !== 'undefined' && !window.navigator.onLine) {
      await queueSaleForLater(saleData)
      return
    }

    try {
      const response = await fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(saleData),
      })

      const result = await response.json()

      if (response.ok && result.saleId) {
        setShowPharmacistModal(false)
        setPharmacistName('')
        router.push(`/receipt/${result.saleId}`)
        return
      }

      alert(`Error: ${result.error || 'Failed to complete sale'}`)
      setIsProcessing(false)
    } catch (error) {
      if (typeof window !== 'undefined' && !window.navigator.onLine) {
        await queueSaleForLater(saleData)
        return
      }

      alert('Error completing sale: ' + (error instanceof Error ? error.message : 'Unknown error'))
      setIsProcessing(false)
    }
  }

  const { subtotal, discountAmount, finalTotal } = calculateTotal()

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-2xl font-semibold text-slate-900">Point of Sale</h1>
        <p className="mt-1 text-sm text-slate-600">Search medicines, build cart, and complete sales</p>
      </div>

      {(isOffline || queuedSalesCount > 0 || isSyncingQueuedSales) && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-sm text-emerald-900">
          {isOffline && (
            <p>Offline mode is active. Sales will be queued on this tablet until connection is back.</p>
          )}
          {!isOffline && isSyncingQueuedSales && (
            <p>Back online. Syncing {queuedSalesCount} queued sale(s)...</p>
          )}
          {!isOffline && !isSyncingQueuedSales && queuedSalesCount > 0 && (
            <p>{queuedSalesCount} queued sale(s) are waiting to sync.</p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <div className="card p-4">
            <h2 className="text-base font-semibold text-slate-900">Search Medicine</h2>
            <input
              type="text"
              value={searchQuery}
              onChange={(event) => {
                const value = event.target.value
                setSearchQuery(value)
                void handleSearch(value)
              }}
              placeholder="Medicine or generic name"
              className="input-field mt-3"
            />

            {searchResults.length > 0 && (
              <div className="mt-3 max-h-56 overflow-y-auto rounded-lg border border-slate-200">
                {searchResults.map((medicine) => (
                  <button
                    key={medicine.id}
                    onClick={() => addToCart(medicine)}
                    className="flex w-full items-start justify-between border-b border-slate-100 px-3 py-2 text-left hover:bg-slate-50 last:border-b-0"
                  >
                    <div>
                      <div className="text-sm font-medium text-slate-900">{medicine.medicine_name}</div>
                      <div className="text-xs text-slate-500">
                        {medicine.generic_name} - {medicine.strength}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-semibold text-emerald-700">
                        {formatCurrency(medicine.selling_price)}
                      </div>
                      <div className="text-xs text-slate-500">Stock: {medicine.quantity_in_stock}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {alerts.length > 0 && (
            <div className="card border-amber-200 bg-amber-50/70 p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-amber-900">Alerts</h3>
                <button
                  onClick={() => setAlerts([])}
                  className="text-xs font-semibold text-amber-700 hover:text-amber-900"
                >
                  Clear
                </button>
              </div>
              <div className="mt-2 space-y-1">
                {alerts.map((alert, idx) => (
                  <p key={idx} className="text-sm text-amber-800">
                    {alert}
                  </p>
                ))}
              </div>
            </div>
          )}

          <div className="card p-4">
            <h2 className="text-base font-semibold text-slate-900">Cart</h2>

            {cart.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No items in cart.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {cart.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">{item.medicine_name}</p>
                      <p className="text-xs text-slate-500">{item.strength}</p>
                      <p className="mt-1 text-xs text-slate-600">
                        {formatCurrency(item.selling_price)} x {item.cart_quantity} ={' '}
                        <span className="font-semibold text-emerald-700">
                          {formatCurrency(item.selling_price * item.cart_quantity)}
                        </span>
                      </p>
                    </div>
                    <div className="ml-3 flex items-center gap-2">
                      <input
                        type="number"
                        value={item.cart_quantity}
                        onChange={(event) => updateQuantity(item.id, Number(event.target.value))}
                        min="1"
                        max={item.quantity_in_stock}
                        className="w-16 rounded-md border border-slate-300 px-2 py-1 text-center text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                      />
                      <button
                        onClick={() => removeFromCart(item.id)}
                        className="rounded-md px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 hover:text-red-800"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="card p-4">
            <h2 className="text-base font-semibold text-slate-900">Discount</h2>
            <div className="mt-3 space-y-2">
              <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700">
                <input
                  type="radio"
                  checked={discountType === 'none'}
                  onChange={() => setDiscountType('none')}
                  className="h-4 w-4 text-emerald-600"
                />
                No discount
              </label>

              <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700">
                <input
                  type="radio"
                  checked={discountType === 'senior'}
                  onChange={() => setDiscountType('senior')}
                  className="h-4 w-4 text-emerald-600"
                />
                Senior citizen (20%)
              </label>

              <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700">
                <input
                  type="radio"
                  checked={discountType === 'custom'}
                  onChange={() => setDiscountType('custom')}
                  className="h-4 w-4 text-emerald-600"
                />
                Custom
              </label>

              {discountType === 'custom' && (
                <input
                  type="number"
                  value={customDiscount}
                  onChange={(event) => setCustomDiscount(Number(event.target.value) || 0)}
                  min="0"
                  max="100"
                  placeholder="Discount %"
                  className="input-field"
                />
              )}
            </div>
          </div>

          <div className="card p-4">
            <h2 className="text-base font-semibold text-slate-900">Payment</h2>
            <select
              value={paymentMethod}
              onChange={(event) => setPaymentMethod(event.target.value)}
              className="input-field mt-3"
            >
              <option value="Cash">Cash</option>
              <option value="GCash">GCash</option>
              <option value="Credit Card">Credit Card</option>
              <option value="Debit Card">Debit Card</option>
            </select>
          </div>

          <div className="card border-emerald-200 bg-emerald-50/60 p-4">
            <h2 className="text-base font-semibold text-slate-900">Summary</h2>
            <div className="mt-3 space-y-1 text-sm">
              <div className="flex justify-between text-slate-700">
                <span>Subtotal</span>
                <span className="font-medium">{formatCurrency(subtotal)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-medium">-{formatCurrency(discountAmount)}</span>
                </div>
              )}
              <div className="mt-2 flex justify-between border-t border-emerald-200 pt-2 text-base font-semibold text-emerald-800">
                <span>Total</span>
                <span>{formatCurrency(finalTotal)}</span>
              </div>
            </div>

            <button
              onClick={completeSale}
              disabled={cart.length === 0 || isProcessing}
              className="btn-success mt-4 w-full justify-center py-2.5 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isProcessing ? 'Processing...' : 'Complete Sale'}
            </button>
          </div>
        </div>
      </div>

      {showPharmacistModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-lg">
            <h2 className="text-lg font-semibold text-slate-900">Confirm Sale</h2>
            <p className="mt-1 text-sm text-slate-600">
              Enter pharmacist name to finish this transaction.
            </p>
            <input
              type="text"
              value={pharmacistName}
              onChange={(event) => setPharmacistName(event.target.value)}
              placeholder="Pharmacist name"
              autoFocus
              onKeyDown={(event) => event.key === 'Enter' && void confirmSale()}
              className="input-field mt-3"
            />
            <div className="mt-4 flex gap-2">
              <button
                onClick={() => {
                  setShowPharmacistModal(false)
                  setPharmacistName('')
                }}
                className="btn-secondary w-full justify-center"
              >
                Cancel
              </button>
              <button
                onClick={() => void confirmSale()}
                disabled={!pharmacistName.trim() || isProcessing}
                className="btn-primary w-full justify-center disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isProcessing ? 'Processing...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

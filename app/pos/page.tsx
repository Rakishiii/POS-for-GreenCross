'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getStoredUser, type SessionUser } from '@/lib/session'
import ErrorModal from '@/app/components/ErrorModal'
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
  generic_name?: string | null
  generic_names?: string[] | string | null
  strength?: string | null
  selling_price: number
  quantity_in_stock: number
}

type CartItem = Medicine & { cart_quantity: number }

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value)

export default function POSPage() {
  const router = useRouter()
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<Medicine[]>([])
  const [cart, setCart] = useState<CartItem[]>([])
  const [editQty, setEditQty] = useState<Record<number, string>>({})
  const [alerts, setAlerts] = useState<string[]>([])
  const [discountType, setDiscountType] = useState<'none' | 'senior' | 'custom'>('none')
  const [customDiscount, setCustomDiscount] = useState<number>(0)
  const [paymentMethod, setPaymentMethod] = useState<string>('Cash')
  const [isProcessing, setIsProcessing] = useState(false)
  const [modalMessage, setModalMessage] = useState<string | null>(null)
  const [modalTitle, setModalTitle] = useState<string | null>(null)
  const [isOffline, setIsOffline] = useState<boolean>(typeof window !== 'undefined' ? !navigator.onLine : false)
  const [queuedSalesCount, setQueuedSalesCount] = useState<number>(0)
  const [isSyncingQueuedSales, setIsSyncingQueuedSales] = useState(false)
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null)

  const buildAuditHeaders = () => {
    if (!currentUser) return {}

    return {
      'x-actor-name': currentUser.name,
      'x-actor-role': currentUser.role,
    }
  }

  const refreshQueueCount = useCallback(async () => {
    const count = await getQueuedSalesCount()
    setQueuedSalesCount(count)
  }, [])

  useEffect(() => {
    setCurrentUser(getStoredUser())
    // Fetch latest medicines from server and populate offline cache
    void (async () => {
      try {
        const res = await fetch('/api/medicines')
        if (res.ok) {
          const data = await res.json()
          // ensure we pass an array of OfflineMedicine-shaped objects
          await cacheMedicines(data)
        }
      } catch (e) {
        // ignore cache errors
      }
    })()
    void refreshQueueCount()

    const onQueueEvent = () => void refreshQueueCount()
    window.addEventListener(OFFLINE_QUEUE_EVENT, onQueueEvent)

    const onOnline = () => {
      setIsOffline(false)
      setIsSyncingQueuedSales(true)
      void syncQueuedSales().finally(() => {
        setIsSyncingQueuedSales(false)
        void refreshQueueCount()
      })
    }

    const onOffline = () => setIsOffline(true)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)

    return () => {
      window.removeEventListener(OFFLINE_QUEUE_EVENT, onQueueEvent)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [refreshQueueCount])

  const handleSearch = useCallback(async (q: string) => {
    if (!q || q.trim().length === 0) {
      setSearchResults([])
      return
    }
    const res = await searchCachedMedicines(q)
    setSearchResults(res)
  }, [])

  const getGenericDisplay = useCallback((medicine: Medicine) => {
    if (Array.isArray(medicine.generic_names)) {
      return medicine.generic_names.filter(Boolean).join(', ')
    }
    if (typeof medicine.generic_names === 'string' && medicine.generic_names.trim()) {
      try {
        const parsed = JSON.parse(medicine.generic_names)
        if (Array.isArray(parsed)) return parsed.filter(Boolean).join(', ')
      } catch {
        return medicine.generic_names
      }
    }
    return medicine.generic_name || ''
  }, [])

  const addToCart = useCallback((m: Medicine) => {
    setCart((prev) => {
      const existing = prev.find((p) => p.id === m.id)
      if (existing) {
        return prev.map((p) => (p.id === m.id ? { ...p, cart_quantity: Math.min(p.cart_quantity + 1, p.quantity_in_stock) } : p))
      }
      return [{ ...m, cart_quantity: 1 }, ...prev]
    })
  }, [])

  const updateQuantity = useCallback((id: number, qty: number) => {
    setCart((prev) => prev.map((p) => (p.id === id ? { ...p, cart_quantity: Math.max(1, Math.min(qty, p.quantity_in_stock)) } : p)))
  }, [])

  const removeFromCart = useCallback((id: number) => setCart((prev) => prev.filter((p) => p.id !== id)), [])

  const calculateTotal = useCallback(() => {
    const subtotal = cart.reduce((s, it) => s + it.selling_price * it.cart_quantity, 0)
    let discountAmount = 0
    if (discountType === 'senior') discountAmount = subtotal * 0.2
    if (discountType === 'custom') discountAmount = (customDiscount / 100) * subtotal
    const finalTotal = Math.max(0, subtotal - discountAmount)
    return { subtotal, discountAmount, finalTotal }
  }, [cart, discountType, customDiscount])

  const resetAfterQueuedSale = useCallback(() => {
    setCart([])
    setAlerts([])
    setDiscountType('none')
    setCustomDiscount(0)
  }, [])

  const queueSaleForLater = useCallback(
    async (saleData: SalePayload) => {
      await enqueueSale(saleData)
      await applySaleToMedicineCache(saleData)
      await refreshQueueCount()
      resetAfterQueuedSale()
      setIsProcessing(false)
      setModalTitle('Offline')
      setModalMessage('You are offline. This sale was saved locally and will sync automatically once the connection returns.')
    },
    [refreshQueueCount, resetAfterQueuedSale]
  )

  async function confirmSale() {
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

    setIsProcessing(true)
    const { subtotal, discountAmount, finalTotal } = calculateTotal()

    const saleData: SalePayload = {
      total_amount: subtotal,
      discount_amount: discountAmount,
      final_amount: finalTotal,
      payment_method: paymentMethod,
      pharmacist_name: currentUser.name,
      user_id: currentUser.id,
      items: cart.map((item) => ({ medicine_id: item.id, quantity: item.cart_quantity, price: item.selling_price })),
    }

    if (typeof window !== 'undefined' && !window.navigator.onLine) {
      await queueSaleForLater(saleData)
      return
    }

    try {
      const response = await fetch('/api/sales', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildAuditHeaders(),
        },
        body: JSON.stringify(saleData),
      })

      const result = await response.json()
      if (response.ok && result.saleId) {
        router.push(`/receipt/${result.saleId}`)
        return
      }

      setModalTitle('Sale error')
      setModalMessage(`Error: ${result.error || 'Failed to complete sale'}`)
      setIsProcessing(false)
    } catch (error) {
      if (typeof window !== 'undefined' && !window.navigator.onLine) {
        await queueSaleForLater(saleData)
        return
      }
      setModalTitle('Sale error')
      setModalMessage('Error completing sale: ' + (error instanceof Error ? error.message : 'Unknown error'))
      setIsProcessing(false)
    }
  }

  const completeSale = async () => confirmSale()

  useEffect(() => {
    // keep queued count fresh periodically (in case other tabs update)
    const t = setInterval(() => void refreshQueueCount(), 5000)
    return () => clearInterval(t)
  }, [refreshQueueCount])

  const { subtotal, discountAmount, finalTotal } = calculateTotal()

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-2xl font-semibold text-slate-900">Point of Sale</h1>
        <p className="mt-1 text-sm text-slate-600">Search medicines, build cart, and complete sales</p>
      </div>

      {(isOffline || queuedSalesCount > 0 || isSyncingQueuedSales) && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-sm text-emerald-900">
          {isOffline && <p>Offline mode is active. Sales will be queued on this tablet until connection is back.</p>}
          {!isOffline && isSyncingQueuedSales && <p>Back online. Syncing {queuedSalesCount} queued sale(s)...</p>}
          {!isOffline && !isSyncingQueuedSales && queuedSalesCount > 0 && <p>{queuedSalesCount} queued sale(s) are waiting to sync.</p>}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="card p-3 sm:p-4">
            <h2 className="text-base font-semibold text-slate-900">Search Medicine</h2>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                const v = e.target.value
                setSearchQuery(v)
                void handleSearch(v)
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
                    className="flex w-full items-start justify-between border-b border-slate-100 px-3 py-2.5 text-left hover:bg-slate-50 last:border-b-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-slate-900">{medicine.medicine_name}</div>
                      <div className="text-xs text-slate-500">{getGenericDisplay(medicine)} - {medicine.strength}</div>
                    </div>
                    <div className="ml-2 text-right">
                      <div className="text-sm font-semibold text-emerald-700">{formatCurrency(medicine.selling_price)}</div>
                      <div className="text-xs text-slate-500">Stock: {medicine.quantity_in_stock}</div>
                    </div>
                  </button>
                ))}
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
                  <div key={item.id} className="flex flex-col gap-2 rounded-lg border border-slate-200 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">{item.medicine_name}</p>
                      <p className="text-xs text-slate-500">{item.strength}</p>
                      <p className="mt-1 text-xs text-slate-600">{formatCurrency(item.selling_price)} x {item.cart_quantity} = <span className="font-semibold text-emerald-700">{formatCurrency(item.selling_price * item.cart_quantity)}</span></p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        value={editQty[item.id] ?? String(item.cart_quantity)}
                        onChange={(e) => setEditQty((s) => ({ ...s, [item.id]: e.target.value }))}
                        onBlur={() => {
                          const raw = editQty[item.id]
                          if (raw === undefined) return
                          const parsed = Number(raw)
                          if (!raw || Number.isNaN(parsed)) {
                            // reset to existing quantity
                            setEditQty((s) => {
                              const copy = { ...s }
                              delete copy[item.id]
                              return copy
                            })
                            return
                          }
                          updateQuantity(item.id, parsed)
                          setEditQty((s) => {
                            const copy = { ...s }
                            delete copy[item.id]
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
                      <button onClick={() => removeFromCart(item.id)} className="rounded-md px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 hover:text-red-800">Remove</button>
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
              <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700"><input type="radio" checked={discountType === 'none'} onChange={() => setDiscountType('none')} className="h-4 w-4" /> No discount</label>
              <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700"><input type="radio" checked={discountType === 'senior'} onChange={() => setDiscountType('senior')} className="h-4 w-4" /> Senior citizen (20%)</label>
              <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700"><input type="radio" checked={discountType === 'custom'} onChange={() => setDiscountType('custom')} className="h-4 w-4" /> Custom</label>
              {discountType === 'custom' && <input type="number" value={customDiscount} onChange={(e) => setCustomDiscount(Number(e.target.value) || 0)} min={0} max={100} placeholder="Discount %" className="input-field" />}
            </div>
          </div>

          <div className="card p-3 sm:p-4">
            <h2 className="text-base font-semibold text-slate-900">Payment</h2>
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="input-field mt-3">
              <option value="Cash">Cash</option>
              <option value="GCash">GCash</option>
              <option value="Credit Card">Credit Card</option>
              <option value="Debit Card">Debit Card</option>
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
    </div>
  )
}

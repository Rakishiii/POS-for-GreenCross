'use client'

import { useCallback, useEffect, useState } from 'react'
import { getStoredUser, type SessionUser } from '@/lib/session'
import ErrorModal from '@/app/components/ErrorModal'
import Pagination from '@/app/components/Pagination'
import { getLocalDateInputValue } from '@/lib/shift-date'
import { formatCurrency, formatDateTime, formatTime } from '@/lib/format'
import { roleAtLeast } from '@/lib/roles'
import PrintReportLink from '@/app/components/PrintReportLink'

const SALES_AUTO_REFRESH_MS = 10000
const PAGE_SIZE = 30

type SalesPreset = 'today' | 'week' | 'month' | 'all' | 'custom'

type PaginationMeta = {
  page: number
  limit: number
  total: number
  totalPages: number
}

interface SaleItem {
  id: string | number
  medicineName: string
  batchNumber?: string | null
  quantity: number
  originalPrice: number
  discountPercent: number
  price: number
}

interface Sale {
  id: string | number
  totalAmount: number
  discountAmount: number
  finalAmount: number
  paymentMethod: string
  customerName?: string | null
  pharmacistName: string
  createdAt: string
  status?: string
  voidReason?: string | null
  voidedAt?: string | null
  prescriptionReference?: string | null
  prescriptionPatient?: string | null
  prescriptionDoctor?: string | null
  amountReceived?: number | null
  changeAmount?: number | null
  paymentReference?: string | null
  seniorPwdName?: string | null
  seniorPwdId?: string | null
  items: SaleItem[]
}

export default function SalesPage() {
  const [sales, setSales] = useState<Sale[]>([])
  const [loading, setLoading] = useState(true)
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null)
  const [editingId, setEditingId] = useState<string | number | null>(null)
  const [editedQuantities, setEditedQuantities] = useState<Record<string, string>>({})
  const [voidingSale, setVoidingSale] = useState<Sale | null>(null)
  const [voidReason, setVoidReason] = useState('')
  const [voidError, setVoidError] = useState('')
  const [voidLoading, setVoidLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null)
  const [modalTitle, setModalTitle] = useState<string | null>(null)
  const [modalMessage, setModalMessage] = useState<string | null>(null)
  const [preset, setPreset] = useState<SalesPreset>('today')
  const [dateFrom, setDateFrom] = useState(() => getLocalDateInputValue())
  const [dateTo, setDateTo] = useState(() => getLocalDateInputValue())
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  })

  const fetchSales = useCallback(async (options: { silent?: boolean } = {}) => {
    if (options.silent) {
      setRefreshing(true)
    }

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
        preset,
      })
      if (preset === 'custom') {
        if (dateFrom) params.set('dateFrom', dateFrom)
        if (dateTo) params.set('dateTo', dateTo)
      }

      const response = await fetch(`/api/sales?${params.toString()}`, { cache: 'no-store' })
      if (!response.ok) throw new Error('Failed to fetch')
      const data = await response.json()
      setSales(Array.isArray(data.items) ? data.items : [])
      if (data.pagination) {
        setPagination(data.pagination)
        if (data.pagination.page !== page) setPage(data.pagination.page)
      }
      setLastUpdatedAt(new Date())
    } catch (error) {
      console.error('Error fetching sales:', error)
      if (!options.silent) {
        setSales([])
      }
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [dateFrom, dateTo, page, preset])

  useEffect(() => {
    setCurrentUser(getStoredUser())
  }, [])

  useEffect(() => {
    void fetchSales()
  }, [fetchSales])

  useEffect(() => {
    const refreshIfSafe = () => {
      if (document.visibilityState !== 'visible') return
      if (editingId !== null || voidingSale || voidLoading) return
      void fetchSales({ silent: true })
    }

    const intervalId = window.setInterval(refreshIfSafe, SALES_AUTO_REFRESH_MS)
    document.addEventListener('visibilitychange', refreshIfSafe)

    return () => {
      window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', refreshIfSafe)
    }
  }, [editingId, fetchSales, voidLoading, voidingSale])

  const canManage = roleAtLeast(currentUser?.role, 'Manager')
  const today = getLocalDateInputValue()

  function selectPreset(nextPreset: SalesPreset) {
    setPreset(nextPreset)
    setPage(1)
  }

  async function voidSale(id: string | number) {
    if (!canManage) {
      setModalTitle('Access required')
      setModalMessage('Manager or Admin access required.')
      return
    }

    const sale = sales.find((entry) => entry.id === id)
    if (!sale) {
      setModalTitle('Sale not found')
      setModalMessage('That sale is no longer available.')
      return
    }

    if (sale.status === 'VOIDED') {
      setModalTitle('Already voided')
      setModalMessage('This sale is already voided.')
      return
    }

    setVoidingSale(sale)
    setVoidReason('')
    setVoidError('')
  }

  async function confirmVoidSale() {
    if (!voidingSale) return

    if (voidReason.trim().length < 3) {
      setVoidError('Please enter a reason for voiding this sale.')
      return
    }

    setVoidError('')
    setVoidLoading(true)
    try {
      const response = await fetch(`/api/sales/${voidingSale.id}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: voidReason.trim() }),
      })
      if (response.ok) {
        await fetchSales({ silent: true })
        setVoidingSale(null)
        setVoidReason('')
      } else {
        const errorData = await response.json().catch(() => ({}))
        setVoidError(errorData.error || 'Failed to void sale')
      }
    } catch (error) {
      console.error('Error voiding sale:', error)
      setVoidError('Failed to void sale. Please try again.')
    } finally {
      setVoidLoading(false)
    }
  }

  async function saveEdit(saleId: string | number) {
    if (!canManage) {
      setModalTitle('Access required')
      setModalMessage('Manager or Admin access required.')
      return
    }

    const parsedQuantities: Record<string, number> = {}
    for (const sale of sales) {
      if (sale.id !== saleId) continue

      for (const item of sale.items) {
        const quantityKey = String(item.id)
        const rawValue = editedQuantities[quantityKey] ?? String(item.quantity)
        const parsedValue = Number(rawValue)

        if (!Number.isInteger(parsedValue) || parsedValue < 1) {
          setModalTitle('Invalid quantity')
          setModalMessage(`Enter a valid quantity for ${item.medicineName}.`)
          return
        }

        parsedQuantities[quantityKey] = parsedValue
      }
    }

    try {
      const response = await fetch(`/api/sales/${saleId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ quantities: parsedQuantities }),
      })
      if (response.ok) {
        setEditingId(null)
        setEditedQuantities({})
        void fetchSales({ silent: true })
      } else {
        const errorData = await response.json().catch(() => ({}))
        setModalTitle('Save failed')
        setModalMessage(errorData.error || 'Failed to save changes.')
      }
    } catch (error) {
      console.error('Error updating sale:', error)
      setModalTitle('Save failed')
      setModalMessage('Failed to save changes. Please try again.')
    }
  }

  const formatRefreshTime = (value: Date | null) => (value ? formatTime(value) : 'Waiting...')
  const printParams = new URLSearchParams(
    preset === 'custom' ? { preset, dateFrom, dateTo } : { preset }
  ).toString()

  // Without a size the receipt opens in the paper size last used on this device.
  const printSale = (saleId: string | number, size?: 'large') => {
    const url = `/receipt/${saleId}?${size ? `size=${size}&` : ''}print=1`
    const printWindow = window.open(url, '_blank')

    if (!printWindow) {
      setModalTitle('Print blocked')
      setModalMessage('The browser blocked the print window. Please allow pop-ups for this site and try again.')
      return
    }

    try {
      printWindow.opener = null
    } catch {
      // Some browsers restrict opener changes; the receipt still opens and prints.
    }
  }

  if (loading) return <div className="py-8 text-center text-sm text-slate-500">Loading sales...</div>

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1>Sales history</h1>
        </div>
        <PrintReportLink href={`/print/sales?${printParams}`} label="Print sales report" />
      </div>

      <div className="card mb-4 p-3 sm:p-4">
        <div className="flex flex-wrap gap-2">
          {([
            ['today', 'Today'],
            ['week', 'This week'],
            ['month', 'This month'],
            ['all', 'All history'],
            ['custom', 'Date range'],
          ] as Array<[SalesPreset, string]>).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => selectPreset(value)}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold transition ${
 preset === value
 ? 'bg-brand-700 text-white'
 : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
 }`}
            >
              {label}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:max-w-xl">
            <label className="text-sm font-semibold text-slate-700">
              From
              <input
                type="date"
                value={dateFrom}
                max={dateTo || today}
                onChange={(event) => {
                  const value = event.target.value
                  setDateFrom(value)
                  if (dateTo && value > dateTo) setDateTo(value)
                  setPage(1)
                }}
                className="input-field mt-1"
              />
            </label>
            <label className="text-sm font-semibold text-slate-700">
              To
              <input
                type="date"
                value={dateTo}
                min={dateFrom || undefined}
                max={today}
                onChange={(event) => {
                  setDateTo(event.target.value)
                  setPage(1)
                }}
                className="input-field mt-1"
              />
            </label>
          </div>
        )}

        <p className="mt-3 text-sm text-slate-500">
          {pagination.total} sale{pagination.total !== 1 ? 's' : ''} in this view.{' '}
          {refreshing ? 'Updating...' : `Updates every ${SALES_AUTO_REFRESH_MS / 1000} seconds, last at ${formatRefreshTime(lastUpdatedAt)}.`}
          {!canManage && ' Only a Manager or Admin can edit or void sales.'}
        </p>
      </div>

      {sales.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500">No sales yet.</div>
      ) : (
        <div className="space-y-3">
          {sales.map((sale) => {
            const isVoided = sale.status === 'VOIDED'

            return (
            <div key={sale.id} className={`card p-4 ${isVoided ? 'border-red-200 bg-red-50/40' : ''}`}>
              <div className="mb-3 flex flex-col gap-2 border-b border-slate-200 pb-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs text-slate-500">
                      Receipt #{String(sale.id).padStart(6, '0')}, {formatDateTime(sale.createdAt)}
                    </p>
                    {isVoided && (
                      <span className="badge-status bg-red-100 text-red-800">Voided</span>
                    )}
                  </div>
                  <p className={`mt-1 text-lg font-semibold ${isVoided ? 'text-red-700 line-through' : 'text-emerald-700'}`}>
                    {formatCurrency(sale.finalAmount)}
                  </p>
                  {isVoided && sale.voidReason && (
                    <p className="mt-1 text-xs font-medium text-red-700">Reason: {sale.voidReason}</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => printSale(sale.id)}
                    className="btn-secondary"
                  >
                    Print receipt
                  </button>
                  <button
                    type="button"
                    onClick={() => printSale(sale.id, 'large')}
                    className="btn-secondary"
                  >
                    Print A4
                  </button>
                  {canManage && !isVoided && (
                    <>
                    {/* Void sits before Edit and hides while editing, so it never takes Cancel's spot. */}
                    {editingId !== sale.id && (
                      <button onClick={() => voidSale(sale.id)} className="btn-danger">
                        Void
                      </button>
                    )}
                    <button
                      onClick={() => {
                        if (editingId === sale.id) {
                          saveEdit(sale.id)
                        } else {
                          setEditingId(sale.id)
                          const quantities: Record<string, string> = {}
                          sale.items.forEach((item) => {
                            quantities[String(item.id)] = String(item.quantity)
                          })
                          setEditedQuantities(quantities)
                        }
                      }}
                      className="btn-primary"
                    >
                      {editingId === sale.id ? 'Save' : 'Edit'}
                    </button>
                    {editingId === sale.id && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null)
                          setEditedQuantities({})
                        }}
                        className="btn-secondary"
                      >
                        Cancel
                      </button>
                    )}
                    </>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-sm sm:min-w-[520px]">
                  <thead className="bg-slate-50">
                    <tr className="border-b border-slate-200">
                      <th className="px-3 py-2 text-left font-semibold text-slate-600">Medicine</th>
                      <th className="px-3 py-2 text-center font-semibold text-slate-600">Qty</th>
                      <th className="hidden px-3 py-2 text-right font-semibold text-slate-600 sm:table-cell">Price</th>
                      <th className="px-3 py-2 text-right font-semibold text-slate-600">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sale.items.map((item) => {
                      const quantityKey = String(item.id)
                      const activeQuantity = editedQuantities[quantityKey] ?? String(item.quantity)

                      return (
                        <tr key={item.id} className="border-b border-slate-100 last:border-b-0">
                          <td className="px-3 py-2 text-slate-800">
                            <div className="flex flex-col gap-1">
                              <span>
                                {item.medicineName}
                                {item.batchNumber && sale.items.filter((other) => other.medicineName === item.medicineName).length > 1 && (
                                  <span className="text-xs text-slate-500"> · Batch #{item.batchNumber}</span>
                                )}
                              </span>
                              <span className="text-xs text-slate-500 sm:hidden">{formatCurrency(item.price)} each</span>
                              {item.discountPercent > 0 || item.originalPrice > item.price ? (
                                <span className="inline-flex w-fit rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                  Line discounted {item.discountPercent > 0 ? `(${item.discountPercent}%)` : ''}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-center">
                            {editingId === sale.id && canManage ? (
                              <input
                                type="number"
                                min="1"
                                value={activeQuantity}
                                onChange={(e) =>
                                  setEditedQuantities({
                                    ...editedQuantities,
                                    [quantityKey]: e.target.value,
                                  })
                                }
                                className="w-16 rounded-md border border-slate-300 px-2 py-1 text-center text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                              />
                            ) : (
                              item.quantity
                            )}
                          </td>
                          <td className="hidden px-3 py-2 text-right text-slate-700 sm:table-cell">{formatCurrency(item.price)}</td>
                          <td className="px-3 py-2 text-right font-medium text-slate-800">
                            {formatCurrency((editingId === sale.id ? Number(activeQuantity) || 0 : item.quantity) * item.price)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {editingId === sale.id && (() => {
                // Same math as the server: new line totals minus the sale's peso discount.
                const newTotal = Math.max(
                  sale.items.reduce((sum, item) => sum + (Number(editedQuantities[String(item.id)] ?? item.quantity) || 0) * item.price, 0) - sale.discountAmount,
                  0,
                )
                const difference = newTotal - sale.finalAmount
                return (
                  <div className="mt-2 text-right text-sm">
                    <p className="font-semibold text-slate-800">
                      New total {formatCurrency(newTotal)}
                      <span className="ml-1 font-normal text-slate-500">(was {formatCurrency(sale.finalAmount)})</span>
                    </p>
                    {Math.abs(difference) >= 0.01 && (
                      <p className="font-bold text-amber-800">
                        {difference > 0
                          ? `Collect ${formatCurrency(difference)} more from the customer. Saving records it with the sale.`
                          : `Give back ${formatCurrency(-difference)} to the customer. Saving records it with the sale.`}
                      </p>
                    )}
                  </div>
                )
              })()}

              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                <span>Payment: {sale.paymentMethod}</span>
                {sale.paymentReference && <span>GCash ref: {sale.paymentReference}</span>}
                {sale.amountReceived != null && (
                  <span>Received {formatCurrency(sale.amountReceived)}, change {formatCurrency(sale.changeAmount ?? 0)}</span>
                )}
                {sale.seniorPwdName && (
                  <span className="font-medium text-slate-700">
                    Senior/PWD: {sale.seniorPwdName}{sale.seniorPwdId ? ` (ID ${sale.seniorPwdId})` : ''}
                  </span>
                )}
                {sale.customerName && <span>Customer: {sale.customerName}</span>}
                <span>Sold by: {sale.pharmacistName}</span>
                {sale.prescriptionReference && (
                  <span className="font-medium text-slate-700">
                    Rx: {sale.prescriptionReference}
                    {sale.prescriptionPatient ? ` (${sale.prescriptionPatient})` : ''}
                  </span>
                )}
                {sale.discountAmount > 0 && (
                  <span className="font-bold text-brand-800">Discount: {formatCurrency(sale.discountAmount)}</span>
                )}
              </div>
            </div>
            )
          })}
          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            pageSize={pagination.limit}
            itemLabel="sales"
            disabled={refreshing}
            onPageChange={setPage}
          />
        </div>
      )}

      {voidingSale && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={
              voidLoading
                ? undefined
                : () => {
                    setVoidingSale(null)
                    setVoidError('')
                  }
            }
          />
          <div className="relative z-10 w-full max-w-md border border-slate-200 bg-white p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-red-700">Void Sale</p>
                <h3 className="mt-1 text-lg font-semibold text-slate-900">
                  Void {formatCurrency(voidingSale.finalAmount)} sale?
                </h3>
              </div>
              <button
                onClick={() => {
                  setVoidingSale(null)
                  setVoidError('')
                }}
                disabled={voidLoading}
                className="rounded-md bg-slate-100 px-2 py-1 text-sm font-semibold text-slate-700 hover:bg-slate-200 disabled:opacity-60"
                aria-label="Close"
              >
                x
              </button>
            </div>

            <p className="mt-4 text-sm leading-6 text-slate-700">
              The sale will remain in history as VOIDED and the sold stock will be restored.
            </p>
            {voidError && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
                {voidError}
              </div>
            )}
            <label className="mt-4 block text-sm font-semibold text-slate-800">
              Reason
              <textarea
                value={voidReason}
                onChange={(event) => {
                  setVoidReason(event.target.value)
                  if (voidError) setVoidError('')
                }}
                rows={3}
                className={`input-field mt-1 ${voidError ? 'border-red-300 focus:border-red-500 focus:ring-red-500/30' : ''}`}
                placeholder="Example: wrong quantity, duplicate receipt, customer cancelled"
                disabled={voidLoading}
              />
            </label>

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                onClick={() => {
                  setVoidingSale(null)
                  setVoidError('')
                }}
                disabled={voidLoading}
                className="btn-secondary"
              >
                Keep sale
              </button>
              <button onClick={confirmVoidSale} disabled={voidLoading} className="btn-danger-solid">
                {voidLoading ? 'Voiding...' : 'Void sale'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ErrorModal
        open={!!modalMessage}
        title={modalTitle || 'Notice'}
        message={modalMessage}
        onClose={() => {
          setModalMessage(null)
          setModalTitle(null)
        }}
      />
    </div>
  )
}

'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getLocalDateInputValue } from '@/lib/shift-date'
import { getStoredUser, type SessionUser } from '@/lib/session'
import { formatCurrency, plural } from '@/lib/format'
import PrintReportLink from '@/app/components/PrintReportLink'

type ShiftSummary = {
  date: string
  cashExpected: number
  cashTotal: number
  nonCashTotal: number
  totalSales: number
  totalDiscounts: number
  voidedSales: number
  transactionCount: number
  voidedCount: number
  costOfGoods: number
  grossProfit: number
  lastClose?: {
    closed_at: string
    cash_difference: number
  } | null
  lastCloseForDate?: {
    closed_at: string
    cash_counted: number
    cash_difference: number
  } | null
  closeHistoryForDate?: Array<{
    id: number
    closed_at: string
    cashier_name: string | null
    opening_cash: number
    cash_expected: number
    cash_counted: number
    cash_difference: number
    non_cash_total: number
    total_sales: number
    total_discounts: number
    voided_sales: number
    transaction_count: number
    voided_count: number
    notes: string | null
  }>
}

function canCloseShift(user: SessionUser | null) {
  return user?.role === 'Manager' || user?.role === 'Admin'
}

export default function ShiftClosePage() {
  const router = useRouter()
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null)
  const [summary, setSummary] = useState<ShiftSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [closing, setClosing] = useState(false)
  const closingRef = useRef(false)
  const [date, setDate] = useState(() => getLocalDateInputValue())
  const [openingCash, setOpeningCash] = useState('')
  const [cashCounted, setCashCounted] = useState('')
  const [notes, setNotes] = useState('')
  const [message, setMessage] = useState('')
  const [messageTone, setMessageTone] = useState<'success' | 'error'>('success')
  const today = getLocalDateInputValue()

  useEffect(() => {
    const user = getStoredUser()
    setCurrentUser(user)

    if (!canCloseShift(user)) {
      router.replace('/dashboard')
      setLoading(false)
    }
  }, [router])

  useEffect(() => {
    if (!canCloseShift(currentUser)) return
    void loadSummary()
  }, [date, currentUser])

  async function loadSummary(options: { keepMessage?: boolean } = {}) {
    setLoading(true)
    if (!options.keepMessage) setMessage('')
    try {
      const response = await fetch(`/api/shifts/summary?date=${date}`, {
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to load shift summary')
      setSummary(data)
      setCashCounted('')
    } catch (error) {
      setMessageTone('error')
      setMessage(error instanceof Error ? error.message : 'Failed to load shift summary')
      setSummary(null)
    } finally {
      setLoading(false)
    }
  }

  async function closeShift() {
    if (!canCloseShift(currentUser)) {
      setMessageTone('error')
      setMessage('Manager or Admin access required.')
      return
    }

    const counted = Number(cashCounted)
    if (cashCounted.trim() === '' || !Number.isFinite(counted) || counted < 0) {
      setMessageTone('error')
      setMessage('Enter a valid cash counted amount before closing the shift.')
      return
    }
    const opening = openingCash.trim() === '' ? 0 : Number(openingCash)
    if (!Number.isFinite(opening) || opening < 0) {
      setMessageTone('error')
      setMessage('Enter a valid opening cash amount, or leave it blank for none.')
      return
    }

    if (closingRef.current) return
    closingRef.current = true
    setClosing(true)
    setMessage('')
    try {
      const response = await fetch('/api/shifts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          date,
          opening_cash: opening,
          cash_counted: counted,
          notes,
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to close shift')
      setNotes('')
      await loadSummary({ keepMessage: true })
      setMessageTone('success')
      setMessage('Shift closed and saved.')
    } catch (error) {
      setMessageTone('error')
      setMessage(error instanceof Error ? error.message : 'Failed to close shift')
    } finally {
      setClosing(false)
      closingRef.current = false
    }
  }

  const openingAmount = Number(openingCash) || 0
  const cashExpected = openingAmount + (summary?.cashExpected || 0)
  // No difference until the drawer has actually been counted.
  const difference = cashCounted.trim() === '' ? null : Number(cashCounted || 0) - cashExpected

  if (!currentUser || !canCloseShift(currentUser)) return null

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1>Shift close</h1>
          <p className="mt-1 text-slate-600">Count the cash drawer at the end of the day and record it.</p>
        </div>
        <PrintReportLink href={`/print/shift-close?date=${date}`} label="Print day report" />
      </div>

      <div className="card p-4">
        <div className="grid gap-3 sm:grid-cols-[220px_1fr] sm:items-end">
          <label className="block text-sm font-semibold text-slate-800">
            Business date
            <input
              type="date"
              value={date}
              max={today}
              onChange={(event) => setDate(event.target.value > today ? today : event.target.value)}
              className="input-field mt-1"
            />
          </label>
          <div className="text-sm text-slate-600">
            Signed in as <span className="font-semibold text-slate-900">{currentUser?.name || 'Unknown'}</span>
          </div>
        </div>
      </div>

      {message && (
        <div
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
        <div className="card p-8 text-center text-sm text-slate-500">Loading shift totals...</div>
      ) : summary ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="dash-stat-card p-4">
              <p className="text-xs font-semibold text-slate-500">Cash expected</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{formatCurrency(cashExpected)}</p>
              <p className="mt-1 text-xs text-slate-500">
                {formatCurrency(openingAmount)} opening + {formatCurrency(summary.cashExpected)} cash sales
              </p>
            </div>
            <div className="dash-stat-card p-4">
              <p className="text-xs font-semibold text-slate-500">Non-cash</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{formatCurrency(summary.nonCashTotal)}</p>
            </div>
            <div className="dash-stat-card p-4">
              <p className="text-xs font-semibold text-slate-500">Transactions</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{summary.transactionCount}</p>
            </div>
            <div className="dash-stat-card p-4">
              <p className="text-xs font-semibold text-slate-500">Voided sales</p>
              <p className="mt-1 text-2xl font-bold text-red-700">{formatCurrency(summary.voidedSales)}</p>
              <p className="mt-1 text-xs text-slate-500">{plural(summary.voidedCount, 'voided sale')}</p>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card p-4">
              <h2 className="text-base font-semibold text-slate-900">Close drawer</h2>
              <label className="mt-3 block text-sm font-semibold text-slate-800">
                Opening cash
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={openingCash}
                  onChange={(event) => setOpeningCash(event.target.value)}
                  placeholder="Cash in the drawer at the start of the day"
                  className="input-field mt-1"
                />
              </label>
              <label className="mt-3 block text-sm font-semibold text-slate-800">
                Cash counted
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={cashCounted}
                  onChange={(event) => setCashCounted(event.target.value)}
                  className="input-field mt-1"
                />
              </label>
              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600">Difference</span>
                  <span className={difference === null ? 'font-semibold text-slate-500' : difference === 0 ? 'font-semibold text-emerald-700' : 'font-semibold text-red-700'}>
                    {difference === null ? '—' : formatCurrency(difference)}
                  </span>
                </div>
              </div>
              {summary.lastCloseForDate && (
                <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                  <p className="font-semibold">This date has a saved close.</p>
                  <p className="mt-1 text-xs">
                    Last saved {new Date(summary.lastCloseForDate.closed_at).toLocaleString('en-PH')} with {formatCurrency(summary.lastCloseForDate.cash_difference)} difference.
                  </p>
                </div>
              )}
              <label className="mt-3 block text-sm font-semibold text-slate-800">
                Notes
                <textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  rows={3}
                  className="input-field mt-1"
                  placeholder="Optional notes for over/short cash, handover, or issues"
                />
              </label>
              <button onClick={closeShift} disabled={closing} className="btn-primary mt-4">
                {closing ? 'Closing...' : 'Close shift'}
              </button>
            </div>

            <div className="card p-4">
              <h2 className="text-base font-semibold text-slate-900">Profit</h2>
              <div className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between"><span>Total sales</span><span>{formatCurrency(summary.totalSales)}</span></div>
                <div className="flex justify-between"><span>Discounts</span><span>{formatCurrency(summary.totalDiscounts)}</span></div>
                <div className="flex justify-between"><span>Cost of goods</span><span>{formatCurrency(summary.costOfGoods)}</span></div>
                <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold text-emerald-700">
                  <span>Gross profit</span><span>{formatCurrency(summary.grossProfit)}</span>
                </div>
              </div>
              {summary.lastClose && (
                <p className="mt-4 text-xs text-slate-500">
                  Last close: {new Date(summary.lastClose.closed_at).toLocaleString('en-PH')} ({formatCurrency(summary.lastClose.cash_difference)} difference)
                </p>
              )}
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="border-b border-slate-200 px-4 py-3">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">Earlier closes</h2>
                  <p className="text-xs text-slate-500">
                    Saved drawer comparisons for {new Date(`${summary.date}T00:00:00`).toLocaleDateString('en-PH')}
                  </p>
                </div>
                <span className="w-fit rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                  {plural((summary.closeHistoryForDate ?? []).length, 'saved close')}
                </span>
              </div>
            </div>

            {(summary.closeHistoryForDate ?? []).length === 0 ? (
              <div className="px-4 py-6 text-center text-sm text-slate-500">
                No saved closes yet for this date.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Saved</th>
                      <th className="px-4 py-3">Staff</th>
                      <th className="px-4 py-3 text-right">Opening</th>
                      <th className="px-4 py-3 text-right">Expected</th>
                      <th className="px-4 py-3 text-right">Counted</th>
                      <th className="px-4 py-3 text-right">Difference</th>
                      <th className="px-4 py-3 text-right">Sales</th>
                      <th className="px-4 py-3">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {(summary.closeHistoryForDate ?? []).map((close) => (
                      <tr key={close.id}>
                        <td className="px-4 py-3 text-slate-700">
                          {new Date(close.closed_at).toLocaleTimeString('en-PH', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{close.cashier_name || 'Unknown'}</td>
                        <td className="px-4 py-3 text-right text-slate-700">{formatCurrency(close.opening_cash)}</td>
                        <td className="px-4 py-3 text-right text-slate-700">{formatCurrency(close.cash_expected)}</td>
                        <td className="px-4 py-3 text-right text-slate-700">{formatCurrency(close.cash_counted)}</td>
                        <td
                          className={`px-4 py-3 text-right font-semibold ${
 close.cash_difference === 0 ? 'text-emerald-700' : 'text-red-700'
 }`}
                        >
                          {formatCurrency(close.cash_difference)}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-700">
                          <div>{formatCurrency(close.total_sales)}</div>
                          <div className="text-xs text-slate-500">
                            {plural(close.transaction_count, 'sale')}, {plural(close.voided_count, 'void')}
                          </div>
                        </td>
                        <td className="max-w-[220px] px-4 py-3 text-slate-600">
                          {close.notes || <span className="text-slate-400">No notes</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  )
}

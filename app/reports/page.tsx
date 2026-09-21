'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { buildActorHeaders } from '@/lib/client-auth'
import { getStoredUser, type SessionUser } from '@/lib/session'

type MonthlyReport = {
  month: string
  monthLabel: string
  totalSales: number
  cashSales: number
  nonCashSales: number
  voidedSales: number
  totalDiscounts: number
  costOfGoods: number
  grossProfit: number
  completedTransactions: number
  voidedTransactions: number
  topMedicines: Array<{
    medicineId: number
    medicineName: string
    quantity: number
    revenue: number
  }>
}

function currentMonthKey() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value || 0)

function canViewReports(user: SessionUser | null) {
  return user?.role === 'Manager' || user?.role === 'Admin'
}

export default function ReportsPage() {
  const router = useRouter()
  const currentMonth = currentMonthKey()
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null)
  const [month, setMonth] = useState(currentMonth)
  const [report, setReport] = useState<MonthlyReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [message, setMessage] = useState('')
  const [messageTone, setMessageTone] = useState<'success' | 'error'>('success')

  useEffect(() => {
    const user = getStoredUser()
    setCurrentUser(user)
    if (!canViewReports(user)) {
      router.replace('/dashboard')
    }
  }, [router])

  const loadReport = useCallback(async () => {
    setLoading(true)
    setMessage('')
    try {
      const response = await fetch(`/api/reports/monthly?month=${encodeURIComponent(month)}`, {
        cache: 'no-store',
        headers: buildActorHeaders(),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to load report')
      setReport(data.report)
    } catch (error) {
      setReport(null)
      setMessageTone('error')
      setMessage(error instanceof Error ? error.message : 'Failed to load report')
    } finally {
      setLoading(false)
    }
  }, [month])

  useEffect(() => {
    if (canViewReports(currentUser)) void loadReport()
  }, [currentUser, loadReport])

  async function exportMonth() {
    if (currentUser?.role !== 'Admin') return

    setExporting(true)
    setMessage('')
    try {
      const response = await fetch('/api/reports/monthly/export', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...buildActorHeaders(),
        },
        body: JSON.stringify({ month }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Archive export failed')
      setMessageTone('success')
      setMessage(`Archive saved as ${data.file.name}. No sales were deleted.`)
    } catch (error) {
      setMessageTone('error')
      setMessage(error instanceof Error ? error.message : 'Archive export failed')
    } finally {
      setExporting(false)
    }
  }

  if (!currentUser || !canViewReports(currentUser)) return null

  const completedMonth = month < currentMonth

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Monthly Sales Report</h1>
          <p className="mt-1 text-sm text-slate-600">Review revenue, discounts, profit, and medicine movement</p>
        </div>
        <label className="block w-full text-sm font-semibold text-slate-700 sm:w-56">
          Report month
          <input
            type="month"
            value={month}
            max={currentMonth}
            onChange={(event) => setMonth(event.target.value || currentMonth)}
            className="input-field mt-1"
          />
        </label>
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
        <div className="card p-8 text-center text-sm text-slate-500">Loading monthly report...</div>
      ) : report ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="dash-stat-card p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total Sales</p>
              <p className="mt-2 text-2xl font-semibold text-emerald-700">{formatCurrency(report.totalSales)}</p>
              <p className="mt-1 text-xs text-slate-500">{report.completedTransactions} completed transaction(s)</p>
            </div>
            <div className="dash-stat-card p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cash</p>
              <p className="mt-2 text-2xl font-semibold text-emerald-700">{formatCurrency(report.cashSales)}</p>
            </div>
            <div className="dash-stat-card p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Non-Cash</p>
              <p className="mt-2 text-2xl font-semibold text-blue-700">{formatCurrency(report.nonCashSales)}</p>
            </div>
            <div className="dash-stat-card p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Voided Sales</p>
              <p className="mt-2 text-2xl font-semibold text-red-700">{formatCurrency(report.voidedSales)}</p>
              <p className="mt-1 text-xs text-slate-500">{report.voidedTransactions} voided transaction(s)</p>
            </div>
            <div className="dash-stat-card p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Discounts</p>
              <p className="mt-2 text-2xl font-semibold text-amber-700">{formatCurrency(report.totalDiscounts)}</p>
            </div>
            <div className="dash-stat-card p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cost of Goods</p>
              <p className="mt-2 text-2xl font-semibold text-slate-800">{formatCurrency(report.costOfGoods)}</p>
            </div>
            <div className="dash-stat-card p-4 sm:col-span-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Gross Profit</p>
              <p className="mt-2 text-2xl font-semibold text-emerald-700">{formatCurrency(report.grossProfit)}</p>
              <p className="mt-1 text-xs text-slate-500">Sales minus recorded cost at time of sale</p>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="border-b border-slate-200 px-4 py-3">
              <h2 className="text-base font-semibold text-slate-900">Top Medicines Sold</h2>
              <p className="mt-1 text-xs text-slate-500">{report.monthLabel}</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Medicine</th>
                    <th className="px-4 py-3 text-right">Quantity</th>
                    <th className="px-4 py-3 text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {report.topMedicines.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-6 text-center text-slate-500">No completed sales in this month.</td>
                    </tr>
                  ) : (
                    report.topMedicines.map((medicine) => (
                      <tr key={medicine.medicineId}>
                        <td className="px-4 py-3 font-medium text-slate-900">{medicine.medicineName}</td>
                        <td className="px-4 py-3 text-right text-slate-700">{medicine.quantity}</td>
                        <td className="px-4 py-3 text-right font-medium text-slate-800">{formatCurrency(medicine.revenue)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {currentUser.role === 'Admin' && (
            <div className="card flex flex-col gap-3 border-blue-200 bg-blue-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Monthly Archive</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Export a compressed copy to the Backups folder. Live sales and audit records remain unchanged.
                </p>
              </div>
              <button
                type="button"
                onClick={exportMonth}
                disabled={!completedMonth || exporting}
                className="btn-primary shrink-0 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {exporting ? 'Exporting...' : completedMonth ? 'Export month' : 'Month still open'}
              </button>
            </div>
          )}
        </>
      ) : null}
    </div>
  )
}

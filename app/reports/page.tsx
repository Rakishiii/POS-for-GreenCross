'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getStoredUser, type SessionUser } from '@/lib/session'
import { formatCurrency, plural } from '@/lib/format'
import { getCurrentMonthKey } from '@/lib/dates'
import PrintReportLink from '@/app/components/PrintReportLink'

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

function canViewReports(user: SessionUser | null) {
  return user?.role === 'Manager' || user?.role === 'Admin'
}

export default function ReportsPage() {
  const router = useRouter()
  const currentMonth = getCurrentMonthKey()
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null)
  const [month, setMonth] = useState(currentMonth)
  const [report, setReport] = useState<MonthlyReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  // Shown inside the archive card, next to the button (the page-top message is out of view there).
  const [exportResult, setExportResult] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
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
    setExportResult(null)
    try {
      const response = await fetch('/api/reports/monthly/export', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ month }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Archive export failed')
      setExportResult({ tone: 'success', text: `Exported to ${data.file.name} in the Backups folder. No sales were deleted.` })
    } catch (error) {
      setExportResult({ tone: 'error', text: error instanceof Error ? error.message : 'Archive export failed' })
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
          <h1>Monthly report</h1>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-end">
        <PrintReportLink href={`/print/monthly-report?month=${month}`} label="Print report" />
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
              <p className="text-xs font-semibold text-slate-500">Total sales</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{formatCurrency(report.totalSales)}</p>
              <p className="mt-1 text-xs text-slate-500">{plural(report.completedTransactions, 'completed sale')}</p>
            </div>
            <div className="dash-stat-card p-4">
              <p className="text-xs font-semibold text-slate-500">Cash</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{formatCurrency(report.cashSales)}</p>
            </div>
            <div className="dash-stat-card p-4">
              <p className="text-xs font-semibold text-slate-500">Non-cash</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{formatCurrency(report.nonCashSales)}</p>
            </div>
            <div className="dash-stat-card p-4">
              <p className="text-xs font-semibold text-slate-500">Voided sales</p>
              <p className="mt-1 text-2xl font-bold text-red-700">{formatCurrency(report.voidedSales)}</p>
              <p className="mt-1 text-xs text-slate-500">{plural(report.voidedTransactions, 'voided sale')}</p>
            </div>
            <div className="dash-stat-card p-4">
              <p className="text-xs font-semibold text-slate-500">Discounts</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{formatCurrency(report.totalDiscounts)}</p>
            </div>
            <div className="dash-stat-card p-4">
              <p className="text-xs font-semibold text-slate-500">Cost of goods</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{formatCurrency(report.costOfGoods)}</p>
            </div>
            <div className="dash-stat-card p-4 sm:col-span-2">
              <p className="text-xs font-semibold text-slate-500">Gross profit</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{formatCurrency(report.grossProfit)}</p>
              <p className="mt-1 text-xs text-slate-500">Sales minus recorded cost at time of sale</p>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="border-b border-slate-200 px-4 py-3">
              <h2 className="text-base font-semibold text-slate-900">Top sellers</h2>
              <p className="mt-1 text-xs text-slate-500">{report.monthLabel}</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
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
                <h2 className="text-base font-semibold text-slate-900">Monthly archive</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Export a compressed copy to the Backups folder. Live sales and audit records remain unchanged.
                </p>
                {exportResult && (
                  <p role="status" className={`mt-2 text-sm font-semibold ${exportResult.tone === 'success' ? 'text-emerald-800' : 'text-red-700'}`}>
                    {exportResult.text}
                  </p>
                )}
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

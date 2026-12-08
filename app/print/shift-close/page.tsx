import { prisma } from '@/lib/prisma'
import { getActorLabel, requirePageRole } from '@/lib/server-auth'
import { parseShiftBusinessDay } from '@/lib/shift-date'
import { calculateDaySummary, getShiftCloseHistory } from '@/lib/shift-summary'
import { formatCurrency, formatLongDate, formatNumber, formatTime } from '@/lib/format'
import PrintDocument, { PrintEmpty, PrintSection, PrintSummary } from '../PrintDocument'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Shift close report' }

export default async function PrintShiftClosePage({ searchParams }: { searchParams: { date?: string } }) {
  const actor = await requirePageRole('Manager')
  const businessDay = parseShiftBusinessDay(searchParams.date ?? null)

  if ('error' in businessDay) {
    return (
      <PrintDocument title="Shift Close Report" printedBy={getActorLabel(actor)}>
        <p className="text-sm">{businessDay.error}</p>
      </PrintDocument>
    )
  }

  const { start, end } = businessDay
  const [summary, history, byCashier] = await Promise.all([
    calculateDaySummary(start, end),
    getShiftCloseHistory(start, end),
    prisma.sale.groupBy({
      by: ['pharmacist_name', 'payment_method'],
      where: { sale_date: { gte: start, lt: end }, status: { not: 'VOIDED' } },
      _sum: { final_amount: true },
      _count: { _all: true },
    }),
  ])

  // One row per cashier with cash / non-cash split.
  const cashiers = new Map<string, { name: string; count: number; cash: number; nonCash: number }>()
  for (const row of byCashier) {
    const name = row.pharmacist_name || 'Unknown'
    const entry = cashiers.get(name) ?? { name, count: 0, cash: 0, nonCash: 0 }
    const amount = row._sum.final_amount || 0
    entry.count += row._count._all
    if (row.payment_method.trim().toLowerCase() === 'cash') entry.cash += amount
    else entry.nonCash += amount
    cashiers.set(name, entry)
  }
  const cashierRows = Array.from(cashiers.values()).sort((a, b) => a.name.localeCompare(b.name))
  const latestClose = history[0] ?? null

  return (
    <PrintDocument
      title="Shift Close Report"
      printedBy={getActorLabel(actor)}
      meta={[['Business day', formatLongDate(start)]]}
    >
      <PrintSummary
        items={[
          ['Total sales', formatCurrency(summary.totalSales)],
          ['Transactions', formatNumber(summary.transactionCount)],
          ['Cash sales', formatCurrency(summary.cashExpected)],
          ['Non-cash (GCash etc.)', formatCurrency(summary.nonCashTotal)],
          ['Discounts', formatCurrency(summary.totalDiscounts)],
          ['Voided', `${formatNumber(summary.voidedCount)} · ${formatCurrency(summary.voidedSales)}`],
          ['Cost of goods', formatCurrency(summary.costOfGoods)],
          ['Gross profit', formatCurrency(summary.grossProfit)],
        ]}
      />

      {latestClose && (
        <PrintSection title="Cash drawer (latest close)">
          <table className="print-table" style={{ maxWidth: 420 }}>
            <tbody>
              <tr>
                <td>Opening cash</td>
                <td className="num">{formatCurrency(latestClose.opening_cash)}</td>
              </tr>
              <tr>
                <td>Cash expected</td>
                <td className="num">{formatCurrency(latestClose.cash_expected)}</td>
              </tr>
              <tr>
                <td>Cash counted</td>
                <td className="num">{formatCurrency(latestClose.cash_counted)}</td>
              </tr>
              <tr>
                <td>
                  <strong>{latestClose.cash_difference < 0 ? 'Short' : latestClose.cash_difference > 0 ? 'Over' : 'Difference'}</strong>
                </td>
                <td className="num">
                  <strong>{formatCurrency(latestClose.cash_difference)}</strong>
                </td>
              </tr>
            </tbody>
          </table>
        </PrintSection>
      )}

      <PrintSection title="Sales by cashier">
        <table className="print-table">
          <thead>
            <tr>
              <th>Cashier</th>
              <th className="num">Transactions</th>
              <th className="num">Cash</th>
              <th className="num">Non-cash</th>
              <th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {cashierRows.length === 0 && <PrintEmpty colSpan={5}>No completed sales on this day.</PrintEmpty>}
            {cashierRows.map((row) => (
              <tr key={row.name}>
                <td>{row.name}</td>
                <td className="num">{formatNumber(row.count)}</td>
                <td className="num">{formatCurrency(row.cash)}</td>
                <td className="num">{formatCurrency(row.nonCash)}</td>
                <td className="num">{formatCurrency(row.cash + row.nonCash)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </PrintSection>

      <PrintSection title="Shift closes recorded for this day">
        <table className="print-table">
          <thead>
            <tr>
              <th>Closed at</th>
              <th>Closed by</th>
              <th className="num">Expected</th>
              <th className="num">Counted</th>
              <th className="num">Difference</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {history.length === 0 && <PrintEmpty colSpan={6}>The shift has not been closed yet.</PrintEmpty>}
            {history.map((close) => (
              <tr key={close.id}>
                <td>{formatTime(close.closed_at)}</td>
                <td>{close.cashier_name || '-'}</td>
                <td className="num">{formatCurrency(close.cash_expected)}</td>
                <td className="num">{formatCurrency(close.cash_counted)}</td>
                <td className="num">{formatCurrency(close.cash_difference)}</td>
                <td>{close.notes || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </PrintSection>

      <div className="mt-10 grid grid-cols-2 gap-10 text-xs">
        <div className="border-t border-slate-800 pt-1 text-center">Prepared by (signature over printed name)</div>
        <div className="border-t border-slate-800 pt-1 text-center">Checked by (signature over printed name)</div>
      </div>
    </PrintDocument>
  )
}

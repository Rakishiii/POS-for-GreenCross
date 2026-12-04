import { getActorLabel, requirePageRole } from '@/lib/server-auth'
import { loadMonthlySalesReport } from '@/lib/sales-report'
import { formatCurrency, formatDate, formatNumber } from '@/lib/format'
import PrintDocument, { PrintEmpty, PrintSection, PrintSummary } from '../PrintDocument'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Monthly sales report' }

export default async function PrintMonthlyReportPage({ searchParams }: { searchParams: { month?: string } }) {
  const actor = await requirePageRole('Manager')
  const result = await loadMonthlySalesReport(searchParams.month ?? null, { topLimit: Infinity })

  if ('error' in result) {
    return (
      <PrintDocument title="Monthly Sales Report" printedBy={getActorLabel(actor)}>
        <p className="text-sm">{result.error}</p>
      </PrintDocument>
    )
  }

  const { report, sales } = result

  // Day-by-day totals for completed sales.
  const days = new Map<string, { date: Date; count: number; total: number; voided: number }>()
  for (const sale of sales) {
    const date = new Date(sale.sale_date)
    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
    const day = days.get(key) ?? { date: new Date(date.getFullYear(), date.getMonth(), date.getDate()), count: 0, total: 0, voided: 0 }
    if (sale.status === 'VOIDED') {
      day.voided += 1
    } else {
      day.count += 1
      day.total += sale.final_amount
    }
    days.set(key, day)
  }
  const dailyRows = Array.from(days.values()).sort((a, b) => a.date.getTime() - b.date.getTime())

  return (
    <PrintDocument title="Monthly Sales Report" printedBy={getActorLabel(actor)} meta={[['Month', report.monthLabel]]}>
      <PrintSummary
        items={[
          ['Total sales', formatCurrency(report.totalSales)],
          ['Transactions', formatNumber(report.completedTransactions)],
          ['Cash', formatCurrency(report.cashSales)],
          ['Non-cash', formatCurrency(report.nonCashSales)],
          ['Discounts', formatCurrency(report.totalDiscounts)],
          ['Cost of goods', formatCurrency(report.costOfGoods)],
          ['Gross profit', formatCurrency(report.grossProfit)],
          ['Voided', `${formatNumber(report.voidedTransactions)} · ${formatCurrency(report.voidedSales)}`],
        ]}
      />

      <PrintSection title="Daily sales">
        <table className="print-table">
          <thead>
            <tr>
              <th>Date</th>
              <th className="num">Transactions</th>
              <th className="num">Voided</th>
              <th className="num">Sales</th>
            </tr>
          </thead>
          <tbody>
            {dailyRows.length === 0 && <PrintEmpty colSpan={4}>No sales this month.</PrintEmpty>}
            {dailyRows.map((day) => (
              <tr key={day.date.toISOString()}>
                <td>{formatDate(day.date)}</td>
                <td className="num">{formatNumber(day.count)}</td>
                <td className="num">{formatNumber(day.voided)}</td>
                <td className="num">{formatCurrency(day.total)}</td>
              </tr>
            ))}
          </tbody>
          {dailyRows.length > 0 && (
            <tfoot>
              <tr>
                <td>Total</td>
                <td className="num">{formatNumber(report.completedTransactions)}</td>
                <td className="num">{formatNumber(report.voidedTransactions)}</td>
                <td className="num">{formatCurrency(report.totalSales)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </PrintSection>

      <PrintSection title="Products sold" note="All products sold this month, most units first.">
        <table className="print-table">
          <thead>
            <tr>
              <th className="num">#</th>
              <th>Product</th>
              <th className="num">Quantity</th>
              <th className="num">Revenue</th>
            </tr>
          </thead>
          <tbody>
            {report.topMedicines.length === 0 && <PrintEmpty colSpan={4}>No completed sales this month.</PrintEmpty>}
            {report.topMedicines.map((medicine, index) => (
              <tr key={medicine.medicineId}>
                <td className="num">{index + 1}</td>
                <td>{medicine.medicineName}</td>
                <td className="num">{formatNumber(medicine.quantity)}</td>
                <td className="num">{formatCurrency(medicine.revenue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </PrintSection>
    </PrintDocument>
  )
}

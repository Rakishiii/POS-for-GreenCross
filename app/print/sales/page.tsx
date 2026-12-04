import { prisma } from '@/lib/prisma'
import { getActorLabel, requirePageRole } from '@/lib/server-auth'
import { getSalesDateRange } from '@/lib/dates'
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '@/lib/format'
import PrintDocument, { PrintEmpty, PrintSummary } from '../PrintDocument'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Sales report' }

// Protects the server if someone prints "All history" on a very large database.
const MAX_ROWS = 5000

type SearchParams = Record<string, string | undefined>

function describeRange(range: ReturnType<typeof getSalesDateRange>) {
  if (!range.start && !range.end) return range.label
  const from = range.start ? formatDate(range.start) : 'Beginning'
  const lastDay = range.end ? new Date(range.end.getTime() - 1) : new Date()
  return `${range.label}: ${from} – ${formatDate(lastDay)}`
}

export default async function PrintSalesPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requirePageRole('Cashier')
  const params = new URLSearchParams(Object.entries(searchParams).filter(([, v]) => v) as [string, string][])
  const range = getSalesDateRange(params)
  const showItems = params.get('compact') !== '1'

  const sales = await prisma.sale.findMany({
    where: {
      sale_date: {
        ...(range.start ? { gte: range.start } : {}),
        ...(range.end ? { lt: range.end } : {}),
      },
    },
    orderBy: { sale_date: 'asc' },
    take: MAX_ROWS + 1,
    select: {
      id: true,
      sale_date: true,
      final_amount: true,
      discount_amount: true,
      payment_method: true,
      customer_name: true,
      pharmacist_name: true,
      status: true,
      void_reason: true,
      user: { select: { name: true } },
      items: {
        select: { id: true, quantity: true, price: true, medicine: { select: { medicine_name: true } } },
      },
    },
  })

  const truncated = sales.length > MAX_ROWS
  const rows = truncated ? sales.slice(0, MAX_ROWS) : sales

  let completed = 0
  let voided = 0
  let gross = 0
  let cash = 0
  let discounts = 0
  let voidedTotal = 0
  for (const sale of rows) {
    if (sale.status === 'VOIDED') {
      voided += 1
      voidedTotal += sale.final_amount
      continue
    }
    completed += 1
    gross += sale.final_amount
    discounts += sale.discount_amount
    if (sale.payment_method.trim().toLowerCase() === 'cash') cash += sale.final_amount
  }

  return (
    <PrintDocument
      title="Sales Report"
      printedBy={getActorLabel(actor)}
      meta={[['Period', describeRange(range)]]}
      toggles={[{ param: 'compact', label: 'Hide item details' }]}
    >
      <PrintSummary
        items={[
          ['Completed sales', formatNumber(completed)],
          ['Total sales', formatCurrency(gross)],
          ['Cash', formatCurrency(cash)],
          ['Non-cash', formatCurrency(gross - cash)],
          ['Discounts given', formatCurrency(discounts)],
          ['Voided', `${formatNumber(voided)} · ${formatCurrency(voidedTotal)}`],
        ]}
      />

      {truncated && (
        <p className="mb-2 text-xs font-semibold">
          Only the first {formatNumber(MAX_ROWS)} sales are listed. Choose a shorter date range for a complete printout.
        </p>
      )}

      <table className="print-table">
        <thead>
          <tr>
            <th>Receipt</th>
            <th>Date &amp; time</th>
            {showItems && <th>Items</th>}
            <th>Payment</th>
            <th>Cashier</th>
            <th>Status</th>
            <th className="num">Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <PrintEmpty colSpan={showItems ? 7 : 6}>No sales in this period.</PrintEmpty>}
          {rows.map((sale) => {
            const isVoided = sale.status === 'VOIDED'
            return (
              <tr key={sale.id}>
                <td>{String(sale.id).padStart(6, '0')}</td>
                <td className="whitespace-nowrap">{formatDateTime(sale.sale_date)}</td>
                {showItems && (
                  <td>
                    {sale.items.map((item) => (
                      <div key={item.id}>
                        {item.medicine.medicine_name} × {item.quantity} @ {formatCurrency(item.price)}
                      </div>
                    ))}
                    {sale.customer_name && <div className="text-[10px] text-slate-500">Customer: {sale.customer_name}</div>}
                  </td>
                )}
                <td>{sale.payment_method}</td>
                <td>{sale.user?.name || sale.pharmacist_name}</td>
                <td>
                  {isVoided ? 'VOIDED' : 'Completed'}
                  {isVoided && sale.void_reason && <div className="text-[10px] text-slate-500">{sale.void_reason}</div>}
                </td>
                <td className="num" style={isVoided ? { textDecoration: 'line-through' } : undefined}>
                  {formatCurrency(sale.final_amount)}
                </td>
              </tr>
            )
          })}
        </tbody>
        {rows.length > 0 && (
          <tfoot>
            <tr>
              <td colSpan={showItems ? 6 : 5}>Total (completed sales only)</td>
              <td className="num">{formatCurrency(gross)}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </PrintDocument>
  )
}

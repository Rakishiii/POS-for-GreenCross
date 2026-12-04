import { prisma } from '@/lib/prisma'
import { getActorLabel, requirePageRole } from '@/lib/server-auth'
import { readPrintDateRange } from '@/lib/print-range'
import { formatDate, formatDateTime, formatNumber } from '@/lib/format'
import PrintDocument, { PrintEmpty, PrintSummary } from '../PrintDocument'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Stock adjustments' }

function formatDelta(value: number) {
  return value > 0 ? `+${formatNumber(value)}` : formatNumber(value)
}

export default async function PrintStockAdjustmentsPage({ searchParams }: { searchParams: { from?: string; to?: string } }) {
  const actor = await requirePageRole('Manager')
  const range = readPrintDateRange(searchParams)

  const adjustments = await prisma.stockAdjustment.findMany({
    where: { created_at: { gte: range.start, lt: range.end } },
    orderBy: { created_at: 'asc' },
  })

  const added = adjustments.filter((a) => a.quantity_change > 0).reduce((sum, a) => sum + a.quantity_change, 0)
  const removed = adjustments.filter((a) => a.quantity_change < 0).reduce((sum, a) => sum + a.quantity_change, 0)

  return (
    <PrintDocument
      title="Stock Adjustments"
      printedBy={getActorLabel(actor)}
      meta={[['Period', `${formatDate(range.start)} – ${formatDate(new Date(range.end.getTime() - 1))}`]]}
      dateRange={{ fromParam: 'from', toParam: 'to', from: range.from, to: range.to }}
    >
      <PrintSummary
        items={[
          ['Adjustments', formatNumber(adjustments.length)],
          ['Units added', formatDelta(added)],
          ['Units removed', formatDelta(removed)],
          ['Net change', formatDelta(added + removed)],
        ]}
      />

      <table className="print-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Product</th>
            <th>Batch</th>
            <th>Type / reason</th>
            <th className="num">Change</th>
            <th className="num">Batch qty</th>
            <th className="num">Total stock</th>
            <th>By</th>
          </tr>
        </thead>
        <tbody>
          {adjustments.length === 0 && <PrintEmpty colSpan={8}>No stock adjustments in this period.</PrintEmpty>}
          {adjustments.map((adjustment) => (
            <tr key={adjustment.id}>
              <td className="whitespace-nowrap">{formatDateTime(adjustment.created_at)}</td>
              <td>{adjustment.medicine_name}</td>
              <td>#{adjustment.batch_number}</td>
              <td>
                {adjustment.adjustment_type.replace(/_/g, ' ')}
                <div className="text-[10px] text-slate-500">{adjustment.reason}</div>
                {adjustment.notes && <div className="text-[10px] text-slate-500">{adjustment.notes}</div>}
              </td>
              <td className="num">{formatDelta(adjustment.quantity_change)}</td>
              <td className="num">
                {adjustment.old_batch_quantity} → {adjustment.new_batch_quantity}
              </td>
              <td className="num">
                {adjustment.old_medicine_stock} → {adjustment.new_medicine_stock}
              </td>
              <td>{adjustment.user_name || 'Unknown'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </PrintDocument>
  )
}

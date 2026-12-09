import { prisma } from '@/lib/prisma'
import { getActorLabel, requirePageRole } from '@/lib/server-auth'
import { readPrintDateRange } from '@/lib/print-range'
import { formatAuditValue, formatDate, formatDateTime, formatNumber } from '@/lib/format'
import PrintDocument, { PrintEmpty } from '../PrintDocument'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Audit log' }

const MAX_ROWS = 5000

/** Turns the stored JSON change record into short "field: old → new" lines. */
function describeChanges(changesJson: string) {
  try {
    const changes = JSON.parse(changesJson)
    if (changes?.deleted_medicine) {
      const med = changes.deleted_medicine
      return [`Deleted product: ${med.generic_name ?? ''} ${med.dosage_form ?? ''} ${med.strength ?? ''}`.trim(), `Stock at deletion: ${med.quantity_in_stock ?? '-'}`]
    }
    return Object.entries(changes as Record<string, any>)
      .filter(([key]) => key !== 'batch_id')
      .map(([key, value]) => {
        const label = key.replace(/_/g, ' ')
        if (value && typeof value === 'object' && 'old' in value && 'new' in value) {
          return `${label}: ${formatAuditValue(value.old)} → ${formatAuditValue(value.new)}`
        }
        return `${label}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`
      })
  } catch {
    return ['(details unavailable)']
  }
}

export default async function PrintAuditPage({
  searchParams,
}: {
  searchParams: { from?: string; to?: string; action?: string }
}) {
  const actor = await requirePageRole('Pharmacist')
  const range = readPrintDateRange(searchParams)
  const action = searchParams.action && searchParams.action !== 'ALL' ? searchParams.action : null

  const logs = await prisma.medicineAuditLog.findMany({
    where: {
      timestamp: { gte: range.start, lt: range.end },
      ...(action ? { action } : {}),
    },
    orderBy: { timestamp: 'asc' },
    take: MAX_ROWS + 1,
  })
  const truncated = logs.length > MAX_ROWS
  const rows = truncated ? logs.slice(0, MAX_ROWS) : logs

  return (
    <PrintDocument
      title="Audit Log"
      printedBy={getActorLabel(actor)}
      meta={[
        ['Period', `${formatDate(range.start)} – ${formatDate(new Date(range.end.getTime() - 1))}`],
        ['Action', action ? action.replace(/_/g, ' ') : 'All'],
        ['Entries', formatNumber(rows.length)],
      ]}
      dateRange={{ fromParam: 'from', toParam: 'to', from: range.from, to: range.to }}
    >
      {truncated && (
        <p className="mb-2 text-xs font-semibold">
          Only the first {formatNumber(MAX_ROWS)} entries are listed. Choose a shorter date range.
        </p>
      )}
      <table className="print-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Action</th>
            <th>Item</th>
            <th>Changes</th>
            <th>By</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <PrintEmpty colSpan={5}>No audit entries in this period.</PrintEmpty>}
          {rows.map((log) => (
            <tr key={log.id}>
              <td className="whitespace-nowrap">{formatDateTime(log.timestamp)}</td>
              <td>{log.action.replace(/_/g, ' ')}</td>
              <td>{log.medicine_name}</td>
              <td>
                {describeChanges(log.changes).map((line, index) => (
                  <div key={index}>{line}</div>
                ))}
              </td>
              <td>{log.user_type}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </PrintDocument>
  )
}

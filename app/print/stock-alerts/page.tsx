import { prisma } from '@/lib/prisma'
import { getActorLabel, requirePageRole } from '@/lib/server-auth'
import { formatCurrency, formatDate, formatExpiry, formatNumber } from '@/lib/format'
import PrintDocument, { PrintEmpty, PrintSection, PrintSummary } from '../PrintDocument'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Stock alerts' }

type SearchParams = Record<string, string | undefined>

export default async function PrintStockAlertsPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requirePageRole('Cashier')
  const months = Math.min(12, Math.max(1, Number(searchParams.months) || 2))
  const now = new Date()
  const threshold = new Date(now)
  threshold.setMonth(threshold.getMonth() + months)

  const batchSelect = {
    id: true,
    batch_number: true,
    expiry_date: true,
    quantity_remaining: true,
    cost_price: true,
    medicine: { select: { medicine_name: true, strength: true } },
    supplier: { select: { supplier_name: true } },
  } as const

  const [lowStock, nearExpiry, expired] = await Promise.all([
    prisma.medicine.findMany({
      where: { is_active: true, quantity_in_stock: { lte: prisma.medicine.fields.reorder_level } },
      orderBy: [{ quantity_in_stock: 'asc' }, { medicine_name: 'asc' }],
      select: {
        id: true,
        medicine_name: true,
        strength: true,
        quantity_in_stock: true,
        reorder_level: true,
        supplier: { select: { supplier_name: true } },
      },
    }),
    prisma.batch.findMany({
      where: {
        is_active: true,
        quantity_remaining: { gt: 0 },
        expiry_date: { gte: now, lte: threshold },
        medicine: { is_active: true },
      },
      orderBy: [{ expiry_date: 'asc' }, { medicine: { medicine_name: 'asc' } }],
      select: batchSelect,
    }),
    prisma.batch.findMany({
      where: {
        is_active: true,
        quantity_remaining: { gt: 0 },
        expiry_date: { lt: now },
        medicine: { is_active: true },
      },
      orderBy: [{ expiry_date: 'asc' }, { medicine: { medicine_name: 'asc' } }],
      select: batchSelect,
    }),
  ])

  const expiredValue = expired.reduce((sum, batch) => sum + batch.quantity_remaining * batch.cost_price, 0)
  const nearExpiryValue = nearExpiry.reduce((sum, batch) => sum + batch.quantity_remaining * batch.cost_price, 0)

  const batchTable = (rows: typeof nearExpiry, emptyText: string) => (
    <table className="print-table">
      <thead>
        <tr>
          <th>Product</th>
          <th>Batch</th>
          <th>Supplier</th>
          <th>Expiry</th>
          <th className="num">Qty</th>
          <th className="num">Value (cost)</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 && <PrintEmpty colSpan={6}>{emptyText}</PrintEmpty>}
        {rows.map((batch) => (
          <tr key={batch.id}>
            <td>
              <strong>{batch.medicine.medicine_name}</strong>
              {batch.medicine.strength && batch.medicine.strength !== 'N/A' && ` ${batch.medicine.strength}`}
            </td>
            <td>#{batch.batch_number}</td>
            <td>{batch.supplier?.supplier_name || '-'}</td>
            <td className="whitespace-nowrap">{formatExpiry(batch.expiry_date)}</td>
            <td className="num">{formatNumber(batch.quantity_remaining)}</td>
            <td className="num">{formatCurrency(batch.quantity_remaining * batch.cost_price)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )

  return (
    <PrintDocument
      title="Stock Alerts"
      printedBy={getActorLabel(actor)}
      meta={[['Near expiry window', `${months} month${months === 1 ? '' : 's'} (until ${formatExpiry(threshold)})`]]}
    >
      <PrintSummary
        items={[
          ['Out of stock', formatNumber(lowStock.filter((medicine) => medicine.quantity_in_stock <= 0).length)],
          ['Low stock items', formatNumber(lowStock.filter((medicine) => medicine.quantity_in_stock > 0).length)],
          ['Near-expiry batches', formatNumber(nearExpiry.length)],
          ['Expired batches', formatNumber(expired.length)],
          ['Expired value (cost)', formatCurrency(expiredValue)],
        ]}
      />

      <PrintSection title="Expired stock still on hand" note="Pull these from the shelf and record a stock adjustment.">
        {batchTable(expired, 'No expired stock on hand.')}
      </PrintSection>

      <PrintSection
        title={`Expiring within ${months} month${months === 1 ? '' : 's'}`}
        note={`Value at cost: ${formatCurrency(nearExpiryValue)}. Consider a promotion for these batches.`}
      >
        {batchTable(nearExpiry, 'No batches expiring in this window.')}
      </PrintSection>

      <PrintSection title="Reorder list" note="Products out of stock or at or below their reorder level.">
        <table className="print-table">
          <thead>
            <tr>
              <th className="num">#</th>
              <th>Product</th>
              <th>Supplier</th>
              <th className="num">In stock</th>
              <th className="num">Reorder level</th>
              <th className="num">Short by</th>
              <th style={{ width: '16%' }}>Qty to order</th>
            </tr>
          </thead>
          <tbody>
            {lowStock.length === 0 && <PrintEmpty colSpan={7}>No products are low in stock.</PrintEmpty>}
            {lowStock.map((medicine, index) => (
              <tr key={medicine.id}>
                <td className="num">{index + 1}</td>
                <td>
                  <strong>{medicine.medicine_name}</strong>
                  {medicine.strength && medicine.strength !== 'N/A' && ` ${medicine.strength}`}
                </td>
                <td>{medicine.supplier?.supplier_name || '-'}</td>
                <td className="num">{medicine.quantity_in_stock <= 0 ? <strong>Out</strong> : formatNumber(medicine.quantity_in_stock)}</td>
                <td className="num">{formatNumber(medicine.reorder_level)}</td>
                <td className="num">{formatNumber(Math.max(0, medicine.reorder_level - medicine.quantity_in_stock))}</td>
                <td />
              </tr>
            ))}
          </tbody>
        </table>
      </PrintSection>
    </PrintDocument>
  )
}

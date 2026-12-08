import { prisma } from '@/lib/prisma'
import { getActorLabel, requirePageRole } from '@/lib/server-auth'
import { buildMedicineWhere, describeMedicineFilters } from '@/lib/medicine-query'
import { formatCurrency, formatExpiry, formatNumber, getGenericDisplay, isNoExpiry } from '@/lib/format'
import PrintDocument, { PrintEmpty, PrintSummary } from '../PrintDocument'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Inventory report' }

type SearchParams = Record<string, string | undefined>

export default async function PrintInventoryPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requirePageRole('Cashier')
  const params = new URLSearchParams(Object.entries(searchParams).filter(([, v]) => v) as [string, string][])
  const showBatches = params.get('batches') === '1'
  const countSheet = params.get('count') === '1'
  const now = new Date()

  const medicines = await prisma.medicine.findMany({
    where: buildMedicineWhere(params),
    orderBy: { medicine_name: 'asc' },
    select: {
      id: true,
      medicine_name: true,
      generic_name: true,
      generic_names: true,
      product_type: true,
      strength: true,
      selling_price: true,
      cost_price: true,
      quantity_in_stock: true,
      reorder_level: true,
      expiry_date: true,
      batches: {
        where: { is_active: true, quantity_remaining: { gt: 0 } },
        orderBy: { expiry_date: 'asc' },
        select: { id: true, batch_number: true, expiry_date: true, quantity_remaining: true, cost_price: true, selling_price: true },
      },
    },
  })

  let totalUnits = 0
  let stockValueAtCost = 0
  let lowStockCount = 0
  let outOfStockCount = 0
  for (const medicine of medicines) {
    totalUnits += medicine.quantity_in_stock
    stockValueAtCost += medicine.batches.length
      ? medicine.batches.reduce((sum, batch) => sum + batch.quantity_remaining * batch.cost_price, 0)
      : medicine.quantity_in_stock * medicine.cost_price
    if (medicine.quantity_in_stock <= 0) outOfStockCount += 1
    else if (medicine.quantity_in_stock <= medicine.reorder_level) lowStockCount += 1
  }

  const columns = countSheet ? 10 : 9

  return (
    <PrintDocument
      title={countSheet ? 'Stock Count Sheet' : 'Inventory Report'}
      printedBy={getActorLabel(actor)}
      meta={[['Filter', describeMedicineFilters(params)]]}
      toggles={[
        { param: 'batches', label: 'Show batches' },
        { param: 'count', label: 'Add "Actual count" column' },
      ]}
    >
      <PrintSummary
        items={[
          ['Products', formatNumber(medicines.length)],
          ['Units in stock', formatNumber(totalUnits)],
          ['Stock value (cost)', formatCurrency(stockValueAtCost)],
          ['Out of stock', formatNumber(outOfStockCount)],
          ['Low stock items', formatNumber(lowStockCount)],
        ]}
      />

      <table className="print-table">
        <thead>
          <tr>
            <th className="num">#</th>
            <th>Product</th>
            <th>Type</th>
            <th>Strength / Size</th>
            <th className="num">SRP</th>
            <th className="num">Cost</th>
            <th className="num">Stock</th>
            <th className="num">Reorder</th>
            <th>Nearest expiry</th>
            {countSheet && <th style={{ width: '18%' }}>Actual count</th>}
          </tr>
        </thead>
        <tbody>
          {medicines.length === 0 && <PrintEmpty colSpan={columns}>No products match this filter.</PrintEmpty>}
          {medicines.map((medicine, index) => {
            const nearestExpiry = medicine.batches[0]?.expiry_date ?? medicine.expiry_date
            const expired = !isNoExpiry(nearestExpiry) && nearestExpiry < now
            const low = medicine.quantity_in_stock <= medicine.reorder_level
            const generic = getGenericDisplay(medicine)

            return [
              <tr key={medicine.id}>
                <td className="num">{index + 1}</td>
                <td>
                  <strong>{medicine.medicine_name}</strong>
                  {generic && <div className="text-[10px] text-slate-500">{generic}</div>}
                </td>
                <td>{medicine.product_type}</td>
                <td>{medicine.strength === 'N/A' ? '-' : medicine.strength}</td>
                <td className="num">{formatCurrency(medicine.selling_price)}</td>
                <td className="num">{formatCurrency(medicine.cost_price)}</td>
                <td className="num">
                  <strong>{formatNumber(medicine.quantity_in_stock)}</strong>
                  {low && <div className="text-[10px] font-semibold">{medicine.quantity_in_stock <= 0 ? 'OUT' : 'LOW'}</div>}
                </td>
                <td className="num">{formatNumber(medicine.reorder_level)}</td>
                <td>
                  {formatExpiry(nearestExpiry)}
                  {expired && <div className="text-[10px] font-semibold">EXPIRED</div>}
                </td>
                {countSheet && <td />}
              </tr>,
              ...(showBatches
                ? medicine.batches.map((batch) => (
                    <tr key={`b-${batch.id}`} className="subrow">
                      <td />
                      <td colSpan={3}>Batch #{batch.batch_number}</td>
                      <td className="num">{formatCurrency(batch.selling_price)}</td>
                      <td className="num">{formatCurrency(batch.cost_price)}</td>
                      <td className="num">{formatNumber(batch.quantity_remaining)}</td>
                      <td />
                      <td>{formatExpiry(batch.expiry_date)}</td>
                      {countSheet && <td />}
                    </tr>
                  ))
                : []),
            ]
          })}
        </tbody>
      </table>
    </PrintDocument>
  )
}

import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import DashboardAutoRefresh from './DashboardAutoRefresh'
import PrintButton from '@/app/components/PrintButton'
import { formatCurrency, formatDate, formatLongDate, formatExpiry } from '@/lib/format'
import { isBatchExpired } from '@/lib/batch-stock'

export const dynamic = 'force-dynamic'
export const revalidate = 0

async function getDashboardData() {
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startOfWeek = new Date(now)
  startOfWeek.setDate(now.getDate() - now.getDay())
  startOfWeek.setHours(0, 0, 0, 0)
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const nearExpiryThreshold = new Date(now)
  nearExpiryThreshold.setMonth(nearExpiryThreshold.getMonth() + 2)

  // Low stock = stock at or below the product's own reorder level (column-to-column comparison in SQL).
  const lowStockWhere = {
    is_active: true,
    quantity_in_stock: { lte: prisma.medicine.fields.reorder_level },
  }

  const [salesToday, salesWeek, salesMonth, nearExpiryBatches, lowStockMedicines, lowStockCount] = await Promise.all([
    prisma.sale.aggregate({
      where: {
        status: { not: 'VOIDED' },
        sale_date: {
          gte: startOfToday,
        },
      },
      _sum: {
        final_amount: true,
      },
      _count: true,
    }),
    prisma.sale.aggregate({
      where: {
        status: { not: 'VOIDED' },
        sale_date: {
          gte: startOfWeek,
        },
      },
      _sum: {
        final_amount: true,
      },
    }),
    prisma.sale.aggregate({
      where: {
        status: { not: 'VOIDED' },
        sale_date: {
          gte: startOfMonth,
        },
      },
      _sum: {
        final_amount: true,
      },
    }),
    prisma.batch.findMany({
      where: {
        is_active: true,
        medicine: {
          is_active: true,
        },
        // Expired batches still holding stock come first: they must be pulled from the shelf.
        expiry_date: {
          lte: nearExpiryThreshold,
        },
        quantity_remaining: { gt: 0 },
      },
      orderBy: [{ expiry_date: 'asc' }, { medicine: { medicine_name: 'asc' } }],
      take: 10,
      select: {
        id: true,
        batch_number: true,
        quantity_remaining: true,
        expiry_date: true,
        medicine: {
          select: {
            medicine_name: true,
            reorder_level: true,
          },
        },
        supplier: {
          select: {
            supplier_name: true,
          },
        },
      },
    }),
    prisma.medicine.findMany({
      where: lowStockWhere,
      orderBy: [{ quantity_in_stock: 'asc' }, { medicine_name: 'asc' }],
      take: 10,
      select: {
        id: true,
        medicine_name: true,
        strength: true,
        quantity_in_stock: true,
        reorder_level: true,
        expiry_date: true,
        supplier: {
          select: {
            supplier_name: true,
          },
        },
      },
    }),
    prisma.medicine.count({ where: lowStockWhere }),
  ])

  return {
    salesToday: salesToday._sum.final_amount || 0,
    transactionsToday: salesToday._count || 0,
    salesWeek: salesWeek._sum.final_amount || 0,
    salesMonth: salesMonth._sum.final_amount || 0,
    lowStockCount,
    nearExpiryBatches,
    lowStockMedicines,
  }
}

export default async function DashboardPage() {
  const data = await getDashboardData()
  const verses = [
    { ref: 'Psalm 23:1', text: 'The Lord is my shepherd; I shall not want.' },
    { ref: 'Philippians 4:13', text: 'I can do all things through Christ who strengthens me.' },
    { ref: 'Jeremiah 29:11', text: 'For I know the plans I have for you, declares the Lord.' },
    { ref: 'Proverbs 3:5-6', text: 'Trust in the Lord with all your heart and lean not on your own understanding.' },
    { ref: 'Matthew 11:28', text: 'Come to me, all who labor and are heavy laden, and I will give you rest.' },
  ]
  const todayIndex = new Date().getDate() % verses.length
  const todaysVerse = verses[todayIndex]
  const averageSaleToday =
    data.transactionsToday > 0 ? data.salesToday / data.transactionsToday : 0

  const today = new Date()
  // Negative once the expiry day has passed (same rule as the POS: expired after the expiry date).
  const daysLeft = (date: Date) => (isBatchExpired(new Date(date)) ? -1 : Math.max(0, Math.ceil((new Date(date).getTime() - today.getTime()) / 86_400_000)))

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1>Dashboard</h1>
          <p className="mt-1 text-slate-600">{formatLongDate(today)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/pos" className="btn-primary no-print">
            New sale
          </Link>
          <Link href="/print/stock-alerts" target="_blank" className="btn-secondary no-print">
            Print stock alerts
          </Link>
          <PrintButton label="Print" />
        </div>
      </div>

      <section aria-label="Sales" className="card grid grid-cols-2 divide-slate-200 sm:grid-cols-[1.4fr_1fr_1fr] sm:divide-x">
        <div className="col-span-2 border-b border-slate-200 p-5 sm:col-span-1 sm:border-b-0">
          <p className="font-bold text-slate-600">Sales today</p>
          <p className="mt-1 text-[2.6rem] font-bold leading-none text-brand-800">{formatCurrency(data.salesToday)}</p>
          <p className="mt-3 text-sm text-slate-600">
            {data.transactionsToday} {data.transactionsToday === 1 ? 'sale' : 'sales'}, average {formatCurrency(averageSaleToday)}
          </p>
        </div>
        <div className="p-5">
          <p className="font-bold text-slate-600">This week</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{formatCurrency(data.salesWeek)}</p>
        </div>
        <div className="border-l border-slate-200 p-5 sm:border-l-0">
          <p className="font-bold text-slate-600">This month</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{formatCurrency(data.salesMonth)}</p>
        </div>
      </section>

      <figure className="border-l-[3px] border-brand-300 pl-4">
        <blockquote className="text-slate-800">{todaysVerse.text}</blockquote>
        <figcaption className="mt-1 text-sm text-slate-500">{todaysVerse.ref}</figcaption>
      </figure>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <section className="card overflow-hidden">
          <div className="flex items-baseline justify-between gap-3 border-b border-slate-200 px-4 py-3">
            <h2>Expired or expiring within 2 months</h2>
            <span className="text-sm text-slate-500">Soonest first</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="table-head">
                <tr>
                  <th className="px-4 py-2">Product</th>
                  <th className="px-4 py-2">Batch</th>
                  <th className="px-4 py-2 text-right">Qty</th>
                  <th className="px-4 py-2">Expires</th>
                  <th className="px-4 py-2 text-right">Days left</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {data.nearExpiryBatches.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                      Nothing expires in the next 2 months.
                    </td>
                  </tr>
                ) : (
                  data.nearExpiryBatches.map((batch) => {
                    const left = daysLeft(batch.expiry_date)
                    return (
                      <tr key={batch.id}>
                        <td className="px-4 py-2 font-bold text-slate-900">{batch.medicine.medicine_name}</td>
                        <td className="px-4 py-2 text-slate-600">#{batch.batch_number}</td>
                        <td className="px-4 py-2 text-right">{batch.quantity_remaining}</td>
                        <td className="whitespace-nowrap px-4 py-2">{formatExpiry(batch.expiry_date)}</td>
                        <td className={`px-4 py-2 text-right font-bold ${left <= 30 ? 'text-red-700' : 'text-amber-700'}`}>{left < 0 ? 'Expired – pull from shelf' : left}</td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card overflow-hidden">
          <div className="flex items-baseline justify-between gap-3 border-b border-slate-200 px-4 py-3">
            <h2>Low on stock</h2>
            <Link href="/print/stock-alerts" target="_blank" className="no-print text-sm font-bold text-brand-700 hover:underline">
              {data.lowStockCount} {data.lowStockCount === 1 ? 'product' : 'products'}, print reorder list
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="table-head">
                <tr>
                  <th className="px-4 py-2">Product</th>
                  <th className="px-4 py-2">Supplier</th>
                  <th className="px-4 py-2 text-right">In stock</th>
                  <th className="px-4 py-2 text-right">Reorder at</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {data.lowStockMedicines.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                      Every product is above its reorder level.
                    </td>
                  </tr>
                ) : (
                  data.lowStockMedicines.map((medicine) => (
                    <tr key={medicine.id}>
                      <td className="px-4 py-2 font-bold text-slate-900">
                        {medicine.medicine_name}
                        {medicine.strength && medicine.strength !== 'N/A' && (
                          <span className="ml-1.5 font-normal text-slate-500">{medicine.strength}</span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-slate-600">{medicine.supplier?.supplier_name || 'None'}</td>
                      <td className={`px-4 py-2 text-right font-bold ${medicine.quantity_in_stock === 0 ? 'text-red-700' : 'text-amber-700'}`}>
                        {medicine.quantity_in_stock}
                      </td>
                      <td className="px-4 py-2 text-right text-slate-600">{medicine.reorder_level}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <DashboardAutoRefresh />
    </div>
  )
}

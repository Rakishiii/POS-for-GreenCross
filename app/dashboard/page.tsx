import { prisma } from '@/lib/prisma'
import Link from 'next/link'
import DashboardAutoRefresh from './DashboardAutoRefresh'
import PrintButton from '@/app/components/PrintButton'
import { formatCurrency, formatDate, formatExpiry } from '@/lib/format'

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
        expiry_date: {
          gte: now,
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

  return (
    <div className="space-y-3">
      <div className="card overflow-hidden border-emerald-200/80 bg-gradient-to-r from-white to-emerald-50/80 p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Control Panel</p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-900">Dashboard</h1>
            <p className="mt-1 text-sm text-slate-600">Daily sales and stock health in one view</p>
          </div>

          <div className="flex flex-col gap-2 md:items-end">
            <div className="flex flex-wrap gap-2">
              <Link href="/pos" className="btn-primary">
                New Sale
              </Link>
              <Link href="/medicines" className="btn-secondary">
                Manage Stock
              </Link>
              <Link href="/print/stock-alerts" target="_blank" className="btn-secondary no-print">
                Print stock alerts
              </Link>
              <PrintButton label="Print dashboard" />
            </div>
            <DashboardAutoRefresh />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <div className="dash-stat-card p-5" data-tone="emerald">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sales Today</p>
          <p className="mt-2 text-3xl font-semibold text-emerald-700">{formatCurrency(data.salesToday)}</p>
          <p className="mt-1 text-xs text-slate-500">Finalized sales in current day</p>
        </div>

        <div className="dash-stat-card p-5" data-tone="teal">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Transactions Today</p>
          <p className="mt-2 text-3xl font-semibold text-teal-700">{data.transactionsToday}</p>
          <p className="mt-1 text-xs text-slate-500">Completed purchases today</p>
        </div>

        <div className="dash-stat-card p-5" data-tone="cyan">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Average Sale Today</p>
          <p className="mt-2 text-3xl font-semibold text-emerald-700">{formatCurrency(averageSaleToday)}</p>
          <p className="mt-1 text-xs text-slate-500">Average value per transaction</p>
        </div>

        <div className="dash-stat-card p-5" data-tone="sky">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sales This Week</p>
          <p className="mt-2 text-3xl font-semibold text-green-700">{formatCurrency(data.salesWeek)}</p>
          <p className="mt-1 text-xs text-slate-500">Total from week start</p>
        </div>

        <div className="dash-stat-card p-5" data-tone="emerald">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sales This Month</p>
          <p className="mt-2 text-3xl font-semibold text-emerald-700">{formatCurrency(data.salesMonth)}</p>
          <p className="mt-1 text-xs text-slate-500">Running month total</p>
        </div>

        <div className="dash-stat-card p-5" data-tone="amber">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Low Stock Items</p>
          <p className="mt-2 text-3xl font-semibold text-amber-700">{data.lowStockCount}</p>
          <p className="mt-1 text-xs text-slate-500">At or below reorder level</p>
        </div>
      </div>

      <div className="card p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">Daily Verse</p>
        <p className="mt-2 text-sm text-slate-800 font-medium">{todaysVerse.text}</p>
        <p className="mt-1 text-xs text-slate-500">{todaysVerse.ref}</p>
      </div>

      <div className="space-y-4">
        <section className="card overflow-hidden border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-4 py-3">
            <h2 className="text-base font-semibold text-slate-900">Near Expiry Batches</h2>
            <p className="mt-1 text-xs text-slate-500">Batch stock expiring within the next 2 months (soonest 10). Use “Print stock alerts” for the full list.</p>
          </div>
          <div className="overflow-hidden">
            <table className="w-full table-fixed text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-[22%] px-4 py-3">Medicine</th>
                  <th className="w-[15%] px-4 py-3">Batch</th>
                  <th className="w-[20%] px-4 py-3">Supplier</th>
                  <th className="w-[13%] px-4 py-3">Batch Stock</th>
                  <th className="w-[14%] px-4 py-3">Reorder Level</th>
                  <th className="w-[16%] px-4 py-3">Expiry Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {data.nearExpiryBatches.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-sm text-slate-500">
                      No near-expiry batches are expiring within the next 2 months.
                    </td>
                  </tr>
                ) : (
                  data.nearExpiryBatches.map((batch) => (
                    <tr key={batch.id} className="hover:bg-slate-50">
                      <td className="break-words px-4 py-3 font-medium text-slate-900">{batch.medicine.medicine_name}</td>
                      <td className="break-words px-4 py-3 text-slate-700">#{batch.batch_number}</td>
                      <td className="break-words px-4 py-3 text-slate-600">{batch.supplier?.supplier_name || 'N/A'}</td>
                      <td className="px-4 py-3 text-slate-700">{batch.quantity_remaining}</td>
                      <td className="px-4 py-3 text-slate-700">{batch.medicine.reorder_level}</td>
                      <td className="break-words px-4 py-3 text-slate-700">{formatDate(batch.expiry_date)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card overflow-hidden border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-4 py-3">
            <h2 className="text-base font-semibold text-slate-900">Low Stock Medicines</h2>
            <p className="mt-1 text-xs text-slate-500">
              {data.lowStockCount > data.lowStockMedicines.length
                ? `Showing the ${data.lowStockMedicines.length} lowest of ${data.lowStockCount} items at or below their reorder level`
                : 'Medicines with stock at or below their reorder level'}
            </p>
          </div>
          <div className="overflow-hidden">
            <table className="w-full table-fixed text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-[26%] px-4 py-3">Medicine</th>
                  <th className="w-[24%] px-4 py-3">Supplier</th>
                  <th className="w-[14%] px-4 py-3">Stock</th>
                  <th className="w-[18%] px-4 py-3">Reorder Level</th>
                  <th className="w-[18%] px-4 py-3">Expiry Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {data.lowStockMedicines.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-sm text-slate-500">
                      No medicines are currently low in stock.
                    </td>
                  </tr>
                ) : (
                  data.lowStockMedicines.map((medicine) => (
                    <tr key={medicine.id} className="hover:bg-slate-50">
                      <td className="break-words px-4 py-3 font-medium text-slate-900">{medicine.medicine_name}</td>
                      <td className="break-words px-4 py-3 text-slate-600">{medicine.supplier?.supplier_name || 'N/A'}</td>
                      <td className="px-4 py-3 text-slate-700">{medicine.quantity_in_stock}</td>
                      <td className="px-4 py-3 text-slate-700">{medicine.reorder_level}</td>
                      <td className="break-words px-4 py-3 text-slate-700">{formatExpiry(medicine.expiry_date)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

    </div>
  )
}

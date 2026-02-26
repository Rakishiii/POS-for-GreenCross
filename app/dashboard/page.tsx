import { prisma } from '@/lib/prisma'
import Link from 'next/link'

export const dynamic = 'force-dynamic'
export const revalidate = 0

async function getDashboardData() {
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startOfWeek = new Date(now)
  startOfWeek.setDate(now.getDate() - now.getDay())
  startOfWeek.setHours(0, 0, 0, 0)
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)

  const salesToday = await prisma.sale.aggregate({
    where: {
      sale_date: {
        gte: startOfToday,
      },
    },
    _sum: {
      final_amount: true,
    },
    _count: true,
  })

  const salesWeek = await prisma.sale.aggregate({
    where: {
      sale_date: {
        gte: startOfWeek,
      },
    },
    _sum: {
      final_amount: true,
    },
  })

  const salesMonth = await prisma.sale.aggregate({
    where: {
      sale_date: {
        gte: startOfMonth,
      },
    },
    _sum: {
      final_amount: true,
    },
  })

  const lowStock = await prisma.medicine.count({
    where: {
      quantity_in_stock: {
        lte: prisma.medicine.fields.reorder_level,
      },
    },
  })

  return {
    salesToday: salesToday._sum.final_amount || 0,
    transactionsToday: salesToday._count || 0,
    salesWeek: salesWeek._sum.final_amount || 0,
    salesMonth: salesMonth._sum.final_amount || 0,
    lowStockCount: lowStock,
  }
}

export default async function DashboardPage() {
  const data = await getDashboardData()
  const formatCurrency = (value: number) =>
    new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value)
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

          <div className="flex flex-wrap gap-2">
            <Link href="/pos" className="btn-primary">
              New Sale
            </Link>
            <Link href="/medicines" className="btn-secondary">
              Manage Stock
            </Link>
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

    </div>
  )
}

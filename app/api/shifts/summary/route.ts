import { prisma } from '@/lib/prisma'
import { requireMinimumRole } from '@/lib/server-auth'
import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
export const revalidate = 0

function getDayRange(rawDate: string | null) {
  const base = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? new Date(`${rawDate}T00:00:00`)
    : new Date()
  const start = new Date(base.getFullYear(), base.getMonth(), base.getDate())
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  return { start, end }
}

export async function GET(request: NextRequest) {
  try {
    const access = requireMinimumRole(request, 'Cashier')
    if (access.response) return access.response

    const { searchParams } = new URL(request.url)
    const { start, end } = getDayRange(searchParams.get('date'))

    const sales = await prisma.sale.findMany({
      where: {
        sale_date: { gte: start, lt: end },
      },
      include: {
        items: true,
      },
      orderBy: { sale_date: 'asc' },
    })

    const completedSales = sales.filter((sale) => (sale as any).status !== 'VOIDED')
    const voidedSales = sales.filter((sale) => (sale as any).status === 'VOIDED')

    const cashTotal = completedSales
      .filter((sale) => sale.payment_method.toLowerCase() === 'cash')
      .reduce((sum, sale) => sum + sale.final_amount, 0)
    const nonCashTotal = completedSales
      .filter((sale) => sale.payment_method.toLowerCase() !== 'cash')
      .reduce((sum, sale) => sum + sale.final_amount, 0)
    const totalSales = completedSales.reduce((sum, sale) => sum + sale.final_amount, 0)
    const totalDiscounts = completedSales.reduce((sum, sale) => sum + sale.discount_amount, 0)
    const voidedTotal = voidedSales.reduce((sum, sale) => sum + sale.final_amount, 0)
    const costOfGoods = completedSales.reduce((sum, sale) => {
      return sum + sale.items.reduce((itemSum, item) => {
        const cost = Number((item as any).cost_price_at_sale || 0)
        const units = Number((item as any).stock_quantity || item.quantity || 0)
        return itemSum + cost * units
      }, 0)
    }, 0)

    const [lastClose, closeHistoryForDate] = await Promise.all([
      prisma.shiftClose.findFirst({
        orderBy: { closed_at: 'desc' },
      }),
      prisma.shiftClose.findMany({
        where: {
          opened_at: {
            gte: start,
            lt: end,
          },
        },
        orderBy: { closed_at: 'desc' },
        select: {
          id: true,
          opened_at: true,
          closed_at: true,
          cashier_name: true,
          cash_expected: true,
          cash_counted: true,
          cash_difference: true,
          non_cash_total: true,
          total_sales: true,
          total_discounts: true,
          voided_sales: true,
          transaction_count: true,
          voided_count: true,
          notes: true,
        },
      }),
    ])
    const lastCloseForDate = closeHistoryForDate[0] ?? null

    return NextResponse.json({
      date: start.toISOString().slice(0, 10),
      openedAt: start,
      closedAt: end,
      cashExpected: cashTotal,
      cashTotal,
      nonCashTotal,
      totalSales,
      totalDiscounts,
      voidedSales: voidedTotal,
      transactionCount: completedSales.length,
      voidedCount: voidedSales.length,
      costOfGoods,
      grossProfit: totalSales - costOfGoods,
      lastClose,
      lastCloseForDate,
      closeHistoryForDate,
    })
  } catch (error) {
    console.error('Error loading shift summary:', error)
    return NextResponse.json({ error: 'Failed to load shift summary' }, { status: 500 })
  }
}

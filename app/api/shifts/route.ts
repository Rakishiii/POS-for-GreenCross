import { prisma } from '@/lib/prisma'
import { getAuditActorLabel } from '@/lib/audit'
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

async function calculateSummary(start: Date, end: Date) {
  const sales = await prisma.sale.findMany({
    where: { sale_date: { gte: start, lt: end } },
    include: { items: true },
  })

  const completedSales = sales.filter((sale) => (sale as any).status !== 'VOIDED')
  const voidedSales = sales.filter((sale) => (sale as any).status === 'VOIDED')
  const cashExpected = completedSales
    .filter((sale) => sale.payment_method.toLowerCase() === 'cash')
    .reduce((sum, sale) => sum + sale.final_amount, 0)
  const nonCashTotal = completedSales
    .filter((sale) => sale.payment_method.toLowerCase() !== 'cash')
    .reduce((sum, sale) => sum + sale.final_amount, 0)

  return {
    cashExpected,
    nonCashTotal,
    totalSales: completedSales.reduce((sum, sale) => sum + sale.final_amount, 0),
    totalDiscounts: completedSales.reduce((sum, sale) => sum + sale.discount_amount, 0),
    voidedSales: voidedSales.reduce((sum, sale) => sum + sale.final_amount, 0),
    transactionCount: completedSales.length,
    voidedCount: voidedSales.length,
  }
}

export async function POST(request: NextRequest) {
  try {
    const access = requireMinimumRole(request, 'Cashier')
    if (access.response) return access.response

    const body = await request.json()
    const { start, end } = getDayRange(typeof body?.date === 'string' ? body.date : null)
    const cashCounted = Number(body?.cash_counted)
    if (!Number.isFinite(cashCounted) || cashCounted < 0) {
      return NextResponse.json({ error: 'Cash counted must be a valid amount' }, { status: 400 })
    }

    const summary = await calculateSummary(start, end)
    const actorLabel = getAuditActorLabel(request)
    const shiftClose = await prisma.$transaction(async (tx) => {
      const saved = await tx.shiftClose.create({
        data: {
          opened_at: start,
          cashier_name: access.actor.name || null,
          user_id: access.actor.id,
          cash_expected: summary.cashExpected,
          cash_counted: cashCounted,
          cash_difference: cashCounted - summary.cashExpected,
          non_cash_total: summary.nonCashTotal,
          total_sales: summary.totalSales,
          total_discounts: summary.totalDiscounts,
          voided_sales: summary.voidedSales,
          transaction_count: summary.transactionCount,
          voided_count: summary.voidedCount,
          notes: typeof body?.notes === 'string' && body.notes.trim() ? body.notes.trim() : null,
        },
      })

      await tx.medicineAuditLog.create({
        data: {
          medicine_id: null,
          medicine_name: `Shift close ${start.toISOString().slice(0, 10)}`,
          action: 'SHIFT_CLOSE',
          user_type: actorLabel,
          changes: JSON.stringify({
            cash_expected: { old: 0, new: summary.cashExpected },
            cash_counted: { old: 0, new: cashCounted },
            cash_difference: { old: 0, new: cashCounted - summary.cashExpected },
            total_sales: { old: 0, new: summary.totalSales },
            voided_sales: { old: 0, new: summary.voidedSales },
          }),
        },
      })

      return saved
    })

    return NextResponse.json({ success: true, shiftClose })
  } catch (error) {
    console.error('Error closing shift:', error)
    return NextResponse.json({ error: 'Failed to close shift' }, { status: 500 })
  }
}

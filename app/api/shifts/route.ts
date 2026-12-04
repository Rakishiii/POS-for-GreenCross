import { prisma } from '@/lib/prisma'
import { getAuditActorLabel } from '@/lib/audit'
import { requireManager } from '@/lib/server-auth'
import { parseShiftBusinessDay } from '@/lib/shift-date'
import { calculateDaySummary } from '@/lib/shift-summary'
import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function POST(request: NextRequest) {
  try {
    const access = await requireManager(request)
    if (access.response) return access.response

    const body = await request.json()
    const businessDay = parseShiftBusinessDay(typeof body?.date === 'string' ? body.date : null)
    if ('error' in businessDay) {
      return NextResponse.json({ error: businessDay.error }, { status: 400 })
    }
    const { start, end } = businessDay
    const cashCounted = Number(body?.cash_counted)
    if (!Number.isFinite(cashCounted) || cashCounted < 0) {
      return NextResponse.json({ error: 'Cash counted must be a valid amount' }, { status: 400 })
    }

    const summary = await calculateDaySummary(start, end)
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

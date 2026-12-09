import { prisma } from '@/lib/prisma'
import { roundMoney } from '@/lib/format'
import { getAuditActorLabel } from '@/lib/audit'
import { requireManager } from '@/lib/server-auth'
import { getLocalDateInputValue, parseShiftBusinessDay } from '@/lib/shift-date'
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

    // Blank opening cash means the drawer started empty.
    const openingCash = body?.opening_cash === undefined || body?.opening_cash === '' ? 0 : Number(body.opening_cash)
    if (!Number.isFinite(openingCash) || openingCash < 0) {
      return NextResponse.json({ error: 'Opening cash must be a valid amount' }, { status: 400 })
    }

    const summary = await calculateDaySummary(start, end)
    const cashExpected = roundMoney(openingCash + summary.cashExpected)
    const cashDifference = roundMoney(cashCounted - cashExpected)
    const actorLabel = getAuditActorLabel(request)
    // A double click (or a retried request) must not save the same close twice.
    const justSaved = await prisma.shiftClose.findFirst({
      where: { user_id: access.actor.id, opened_at: start, created_at: { gte: new Date(Date.now() - 15_000) } },
      select: { id: true },
    })
    if (justSaved) {
      return NextResponse.json({ error: 'This shift close was just saved. Check the history below.' }, { status: 409 })
    }

    const shiftClose = await prisma.$transaction(async (tx) => {
      const saved = await tx.shiftClose.create({
        data: {
          opened_at: start,
          cashier_name: access.actor.name || null,
          user_id: access.actor.id,
          opening_cash: openingCash,
          cash_expected: cashExpected,
          cash_counted: cashCounted,
          cash_difference: cashDifference,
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
          medicine_name: `Shift close ${getLocalDateInputValue(start)}`,
          action: 'SHIFT_CLOSE',
          user_type: actorLabel,
          changes: JSON.stringify({
            opening_cash: { old: 0, new: openingCash },
            cash_expected: { old: 0, new: cashExpected },
            cash_counted: { old: 0, new: cashCounted },
            cash_difference: { old: 0, new: cashDifference },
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

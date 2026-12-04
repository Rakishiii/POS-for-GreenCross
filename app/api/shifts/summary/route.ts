import { prisma } from '@/lib/prisma'
import { requireManager } from '@/lib/server-auth'
import { parseShiftBusinessDay } from '@/lib/shift-date'
import { calculateDaySummary, getShiftCloseHistory } from '@/lib/shift-summary'
import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: NextRequest) {
  try {
    const access = await requireManager(request)
    if (access.response) return access.response

    const { searchParams } = new URL(request.url)
    const businessDay = parseShiftBusinessDay(searchParams.get('date'))
    if ('error' in businessDay) {
      return NextResponse.json({ error: businessDay.error }, { status: 400 })
    }
    const { start, end } = businessDay

    const [summary, lastClose, closeHistoryForDate] = await Promise.all([
      calculateDaySummary(start, end),
      prisma.shiftClose.findFirst({ orderBy: { closed_at: 'desc' } }),
      getShiftCloseHistory(start, end),
    ])

    return NextResponse.json({
      date: businessDay.date,
      openedAt: start,
      closedAt: end,
      ...summary,
      lastClose,
      lastCloseForDate: closeHistoryForDate[0] ?? null,
      closeHistoryForDate,
    })
  } catch (error) {
    console.error('Error loading shift summary:', error)
    return NextResponse.json({ error: 'Failed to load shift summary' }, { status: 500 })
  }
}

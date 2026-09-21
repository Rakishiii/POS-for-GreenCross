import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
export const revalidate = 0

function parseDays(value: string | null) {
  const days = Number(value ?? 60)
  return Number.isInteger(days) && days > 0 ? days : 60
}

function parseDateOnly(value: string | null) {
  if (!value) return null

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day, 23, 59, 59, 999)

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null
  }

  return date
}

function startOfToday() {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

export async function GET(request: NextRequest) {
  try {
    const days = parseDays(request.nextUrl.searchParams.get('days'))
    const requestedCutoffDate = request.nextUrl.searchParams.get('cutoffDate')
    const today = startOfToday()
    const parsedCutoffDate = parseDateOnly(requestedCutoffDate)

    if (requestedCutoffDate && !parsedCutoffDate) {
      return NextResponse.json({ error: 'cutoffDate must be a valid YYYY-MM-DD date' }, { status: 400 })
    }

    const cutoffDate = parsedCutoffDate ?? (() => {
      const fallback = new Date(today)
      fallback.setDate(fallback.getDate() + days)
      fallback.setHours(23, 59, 59, 999)
      return fallback
    })()

    if (cutoffDate < today) {
      return NextResponse.json({
        cutoffDate: requestedCutoffDate,
        count: 0,
        batches: [],
      })
    }

    const batches = await prisma.batch.findMany({
      where: {
        is_active: true,
        medicine: {
          is_active: true,
        },
        quantity_remaining: { gt: 0 },
        expiry_date: {
          gte: today,
          lte: cutoffDate,
        },
      },
      orderBy: { expiry_date: 'asc' },
      include: {
        medicine: {
          select: {
            id: true,
            medicine_name: true,
            selling_price: true,
            wholesaler_price: true,
            reseller_price: true,
            cost_price: true,
            quantity_in_stock: true,
          },
        },
        supplier: {
          select: {
            id: true,
            supplier_name: true,
          },
        },
      },
    })

    return NextResponse.json({
      days: requestedCutoffDate ? null : days,
      cutoffDate: requestedCutoffDate ?? cutoffDate.toISOString().slice(0, 10),
      count: batches.length,
      batches,
    })
  } catch (error) {
    console.error('Error fetching near-expiry batches:', error)
    return NextResponse.json({ error: 'Failed to fetch near-expiry batches' }, { status: 500 })
  }
}

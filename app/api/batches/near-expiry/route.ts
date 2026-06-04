import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { isWithinDays } from '@/lib/promotions'

export const dynamic = 'force-dynamic'
export const revalidate = 0

function parseDays(value: string | null) {
  const days = Number(value ?? 60)
  return Number.isInteger(days) && days > 0 ? days : 60
}

export async function GET(request: NextRequest) {
  try {
    const days = parseDays(request.nextUrl.searchParams.get('days'))
    const batches = await prisma.batch.findMany({
      where: { is_active: true },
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

    const filtered = batches.filter((batch) => isWithinDays(new Date(batch.expiry_date), days))

    return NextResponse.json({
      days,
      count: filtered.length,
      batches: filtered,
    })
  } catch (error) {
    console.error('Error fetching near-expiry batches:', error)
    return NextResponse.json({ error: 'Failed to fetch near-expiry batches' }, { status: 500 })
  }
}

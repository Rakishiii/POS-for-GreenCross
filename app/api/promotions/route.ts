import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { parsePromotionRule, serializePromotionRule, isPromotionActive } from '@/lib/promotions'
import { requireAdmin } from '@/lib/server-auth'

function parsePromotionIdList(value: unknown) {
  if (!Array.isArray(value)) return [] as number[]

  return value
    .map((item) => Number(item))
    .filter((item) => Number.isInteger(item))
}

export async function GET(request: NextRequest) {
  try {
    const activeOnly = request.nextUrl.searchParams.get('active') === 'true'

    const promotions = await prisma.promotion.findMany({
      orderBy: { created_at: 'desc' },
      include: {
        targets: {
          include: {
            batch: {
              select: {
                id: true,
                batch_number: true,
                expiry_date: true,
                quantity_remaining: true,
                medicine: {
                  select: {
                    id: true,
                    medicine_name: true,
                    selling_price: true,
                  },
                },
              },
            },
          },
        },
      },
    })

    const payload = promotions
      .map((promotion) => ({
        ...promotion,
        rule: parsePromotionRule(promotion.rule),
        active_now: isPromotionActive(promotion),
      }))
      .filter((promotion) => (activeOnly ? promotion.active_now : true))

    return NextResponse.json(payload)
  } catch (error) {
    console.error('Error fetching promotions:', error)
    return NextResponse.json({ error: 'Failed to fetch promotions' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const access = requireAdmin(request)
    if (access.response) return access.response

    const data = await request.json()
    const batchIds = parsePromotionIdList(data.batch_ids)

    if (!data.name || !String(data.name).trim()) {
      return NextResponse.json({ error: 'Promotion name is required' }, { status: 400 })
    }

    if (!data.type || !['percent', 'fixed', 'bogo'].includes(String(data.type))) {
      return NextResponse.json({ error: 'Promotion type must be percent, fixed, or bogo' }, { status: 400 })
    }

    // Prevent assigning batches that are already targeted by another active promotion
    if (batchIds.length > 0) {
      const now = new Date()
      const conflicts = await prisma.promotionTarget.findMany({
        where: {
          batch_id: { in: batchIds },
          promotion: {
            active: true,
            AND: [
              { OR: [{ start_date: null }, { start_date: { lte: now } }] },
              { OR: [{ end_date: null }, { end_date: { gte: now } }] },
            ],
          },
        },
        include: { promotion: true },
      })

      if (conflicts.length > 0) {
        const msgs = conflicts.map((c) => `Batch ${c.batch_id} is already targeted by promotion "${c.promotion.name}"`).join('; ')
        return NextResponse.json({ error: `Some batches are already targeted by active promotions: ${msgs}` }, { status: 400 })
      }
    }

    const promotion = await prisma.promotion.create({
      data: {
        name: String(data.name).trim(),
        type: String(data.type),
        value: data.value !== undefined && data.value !== null && data.value !== '' ? Number(data.value) : null,
        rule: serializePromotionRule(data.rule),
        start_date: data.start_date ? new Date(data.start_date) : null,
        end_date: data.end_date ? new Date(data.end_date) : null,
        created_by: data.created_by !== undefined && data.created_by !== null ? Number(data.created_by) : null,
        active: data.active !== undefined ? Boolean(data.active) : true,
        targets: batchIds.length > 0 ? {
          create: batchIds.map((batchId) => ({
            batch_id: batchId,
            applied_by: data.applied_by !== undefined && data.applied_by !== null ? Number(data.applied_by) : null,
          })),
        } : undefined,
      },
      include: {
        targets: true,
      },
    })

    return NextResponse.json({
      ...promotion,
      rule: parsePromotionRule(promotion.rule),
      active_now: isPromotionActive(promotion),
    })
  } catch (error) {
    console.error('Error creating promotion:', error)
    return NextResponse.json({ error: 'Failed to create promotion' }, { status: 500 })
  }
}

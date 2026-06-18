import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server-auth'
import { parsePromotionRule } from '@/lib/promotions'

function parseId(rawId: string) {
  const id = parseInt(rawId, 10)
  return Number.isInteger(id) ? id : null
}

function parseIdList(value: unknown) {
  if (!Array.isArray(value)) return [] as number[]
  return value.map((item) => Number(item)).filter((item) => Number.isInteger(item))
}

function parseDateOnlyEndOfDay(value: unknown) {
  if (typeof value !== 'string') return null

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

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const access = requireAdmin(request)
    if (access.response) return access.response

    const promotionId = parseId(params.id)
    if (!promotionId) {
      return NextResponse.json({ error: 'Invalid promotion id' }, { status: 400 })
    }

    const data = await request.json()
    const batchIds = parseIdList(data.batch_ids)

    if (batchIds.length === 0) {
      return NextResponse.json({ error: 'batch_ids is required' }, { status: 400 })
    }

    const promotion = await prisma.promotion.findUnique({ where: { id: promotionId } })
    if (!promotion) {
      return NextResponse.json({ error: 'Promotion not found' }, { status: 404 })
    }

    const rule = parsePromotionRule(promotion.rule)
    const expiryCutoffDate = parseDateOnlyEndOfDay(rule.expiryCutoffDate)

    if (rule.expiryCutoffDate && !expiryCutoffDate) {
      return NextResponse.json({ error: 'Promotion has an invalid expiry cutoff date' }, { status: 400 })
    }

    if (expiryCutoffDate) {
      const today = startOfToday()
      const outOfRangeBatches = await prisma.batch.findMany({
        where: {
          id: { in: batchIds },
          OR: [
            { is_active: false },
            { quantity_remaining: { lte: 0 } },
            { expiry_date: { lt: today } },
            { expiry_date: { gt: expiryCutoffDate } },
          ],
        },
        select: {
          batch_number: true,
          medicine: {
            select: {
              medicine_name: true,
            },
          },
        },
      })

      if (outOfRangeBatches.length > 0) {
        const messages = outOfRangeBatches
          .map((batch) => `${batch.medicine.medicine_name} batch #${batch.batch_number}`)
          .join(', ')
        return NextResponse.json(
          { error: `Some selected batches are outside the expiry cutoff date: ${messages}` },
          { status: 400 }
        )
      }
    }

    // Prevent attaching batches that are already targeted by other active promotions
    if (batchIds.length > 0) {
      const now = new Date()
      const conflicts = await prisma.promotionTarget.findMany({
        where: {
          batch_id: { in: batchIds },
          promotion: {
            id: { not: promotionId },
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
        const msgs = conflicts.map((c) => `Batch ${c.batch_id} already targeted by promotion "${c.promotion.name}"`).join('; ')
        return NextResponse.json({ error: `Cannot attach batches: ${msgs}` }, { status: 400 })
      }
    }

    const existingTargets = await prisma.promotionTarget.findMany({
      where: {
        promotion_id: promotionId,
        batch_id: { in: batchIds },
      },
      select: { batch_id: true },
    })
    const existingBatchIds = new Set(existingTargets.map((item) => item.batch_id))

    const toCreate = batchIds.filter((batchId) => !existingBatchIds.has(batchId))

    if (toCreate.length > 0) {
      await prisma.promotionTarget.createMany({
        data: toCreate.map((batchId) => ({
          promotion_id: promotionId,
          batch_id: batchId,
          applied_by: data.applied_by !== undefined && data.applied_by !== null ? Number(data.applied_by) : null,
        })),
      })
    }

    const updated = await prisma.promotion.findUnique({
      where: { id: promotionId },
      include: {
        targets: true,
      },
    })

    return NextResponse.json(updated)
  } catch (error) {
    console.error('Error attaching batches to promotion:', error)
    return NextResponse.json({ error: 'Failed to attach batches' }, { status: 500 })
  }
}

import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'

function parseId(rawId: string) {
  const id = parseInt(rawId, 10)
  return Number.isInteger(id) ? id : null
}

function parseIdList(value: unknown) {
  if (!Array.isArray(value)) return [] as number[]
  return value.map((item) => Number(item)).filter((item) => Number.isInteger(item))
}

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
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

import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server-auth'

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
    const access = await requireAdmin(request)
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

    await prisma.promotionTarget.deleteMany({
      where: {
        promotion_id: promotionId,
        batch_id: { in: batchIds },
      },
    })

    const updated = await prisma.promotion.findUnique({
      where: { id: promotionId },
      include: {
        targets: true,
      },
    })

    return NextResponse.json(updated)
  } catch (error) {
    console.error('Error detaching batches from promotion:', error)
    return NextResponse.json({ error: 'Failed to detach batches' }, { status: 500 })
  }
}

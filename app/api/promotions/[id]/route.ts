import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { parsePromotionRule, serializePromotionRule, isPromotionActive } from '@/lib/promotions'
import { promotionValueError } from '@/lib/promotions'
import { fixedPromotionPriceError, promotionDateRange } from '@/lib/promotion-dates'
import { requireAdmin } from '@/lib/server-auth'

function parseId(rawId: string) {
  const id = parseInt(rawId, 10)
  return Number.isInteger(id) ? id : null
}

export async function PUT(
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
    const existingPromotion = await prisma.promotion.findUnique({
      where: { id: promotionId },
    })

    if (!existingPromotion) {
      return NextResponse.json({ error: 'Promotion not found' }, { status: 404 })
    }

    const nextType = data.type !== undefined ? String(data.type) : existingPromotion.type
    if (!['percent', 'fixed', 'bogo'].includes(nextType)) {
      return NextResponse.json({ error: 'Promotion type must be percent, fixed, or bogo' }, { status: 400 })
    }
    const nextValue = data.value !== undefined ? data.value : existingPromotion.value
    const valueError = promotionValueError(nextType, nextValue)
    if (valueError) return NextResponse.json({ error: valueError }, { status: 400 })
    const dates = promotionDateRange(data.start_date, data.end_date)
    if (dates.start === undefined || dates.end === undefined) {
      return NextResponse.json({ error: 'Enter valid start and end dates.' }, { status: 400 })
    }
    const nextStart = data.start_date !== undefined ? dates.start : existingPromotion.start_date
    const nextEnd = data.end_date !== undefined ? dates.end : existingPromotion.end_date
    if (nextStart && nextEnd && nextEnd < nextStart) {
      return NextResponse.json({ error: 'The end date must be on or after the start date.' }, { status: 400 })
    }
    const targetBatchIds = (await prisma.promotionTarget.findMany({ where: { promotion_id: promotionId }, select: { batch_id: true } }))
      .map((target) => target.batch_id)
    const priceError = await fixedPromotionPriceError(nextType, nextValue, targetBatchIds)
    if (priceError) return NextResponse.json({ error: priceError }, { status: 400 })

    const updatedPromotion = await prisma.promotion.update({
      where: { id: promotionId },
      data: {
        name: data.name !== undefined ? String(data.name).trim() : existingPromotion.name,
        type: nextType,
        value: nextType === 'bogo' ? null : Number(nextValue),
        rule: data.rule !== undefined ? serializePromotionRule(data.rule) : existingPromotion.rule,
        start_date: nextStart,
        end_date: nextEnd,
        active: data.active !== undefined ? Boolean(data.active) : existingPromotion.active,
      },
      include: {
        targets: true,
      },
    })

    return NextResponse.json({
      ...updatedPromotion,
      rule: parsePromotionRule(updatedPromotion.rule),
      active_now: isPromotionActive(updatedPromotion),
    })
  } catch (error) {
    console.error('Error updating promotion:', error)
    return NextResponse.json({ error: 'Failed to update promotion' }, { status: 500 })
  }
}

export async function DELETE(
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

    const existingPromotion = await prisma.promotion.findUnique({
      where: { id: promotionId },
    })

    if (!existingPromotion) {
      return NextResponse.json({ error: 'Promotion not found' }, { status: 404 })
    }

    await prisma.promotion.deleteMany({ where: { id: promotionId } })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting promotion:', error)
    return NextResponse.json({ error: 'Failed to delete promotion' }, { status: 500 })
  }
}

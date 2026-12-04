import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { parsePromotionRule, serializePromotionRule, isPromotionActive } from '@/lib/promotions'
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

    const updatedPromotion = await prisma.promotion.update({
      where: { id: promotionId },
      data: {
        name: data.name !== undefined ? String(data.name).trim() : existingPromotion.name,
        type: data.type !== undefined ? String(data.type) : existingPromotion.type,
        value: data.value !== undefined ? (data.value === '' || data.value === null ? null : Number(data.value)) : existingPromotion.value,
        rule: data.rule !== undefined ? serializePromotionRule(data.rule) : existingPromotion.rule,
        start_date: data.start_date !== undefined ? (data.start_date ? new Date(data.start_date) : null) : existingPromotion.start_date,
        end_date: data.end_date !== undefined ? (data.end_date ? new Date(data.end_date) : null) : existingPromotion.end_date,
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

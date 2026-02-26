import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'

function parseSaleId(rawId: string) {
  const saleId = parseInt(rawId, 10)
  return Number.isInteger(saleId) ? saleId : null
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const saleId = parseSaleId(params.id)
    if (!saleId) {
      return NextResponse.json({ error: 'Invalid sale id' }, { status: 400 })
    }

    const sale = await prisma.sale.findUnique({
      where: { id: saleId },
      include: {
        items: {
          include: {
            medicine: true,
          },
        },
      },
    })

    if (!sale) {
      return NextResponse.json({ error: 'Sale not found' }, { status: 404 })
    }

    const itemSummary = sale.items
      .map((item) => `${item.medicine.medicine_name} x${item.quantity}`)
      .join(', ')

    await prisma.$transaction(async (tx) => {
      for (const item of sale.items) {
        await tx.medicine.update({
          where: { id: item.medicine_id },
          data: {
            quantity_in_stock: {
              increment: item.quantity,
            },
          },
        })
      }

      // SaleItem rows are removed automatically via onDelete: Cascade.
      await tx.sale.delete({
        where: { id: saleId },
      })

      await tx.medicineAuditLog.create({
        data: {
          medicine_id: null,
          medicine_name: `Sale #${sale.id}`,
          action: 'DELETE',
          user_type: 'boss',
          changes: JSON.stringify({
            total_amount: { old: sale.total_amount, new: 0 },
            final_amount: { old: sale.final_amount, new: 0 },
            payment_method: { old: sale.payment_method, new: 'Deleted' },
            pharmacist_name: { old: sale.pharmacist_name, new: 'Deleted' },
            items: { old: itemSummary || 'No items', new: 'Deleted' },
          }),
        },
      })
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting sale:', error)
    return NextResponse.json({ error: 'Failed to delete sale' }, { status: 500 })
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const saleId = parseSaleId(params.id)
    if (!saleId) {
      return NextResponse.json({ error: 'Invalid sale id' }, { status: 400 })
    }

    const body = await request.json()
    const quantities = body?.quantities as Record<string, number> | undefined
    if (!quantities || typeof quantities !== 'object') {
      return NextResponse.json({ error: 'Invalid quantities payload' }, { status: 400 })
    }

    const sale = await prisma.sale.findUnique({
      where: { id: saleId },
      include: {
        items: {
          include: {
            medicine: true,
          },
        },
      },
    })

    if (!sale) {
      return NextResponse.json({ error: 'Sale not found' }, { status: 404 })
    }

    const normalizedQuantities = new Map<number, number>()
    for (const item of sale.items) {
      const rawQuantity = quantities[String(item.id)]
      const nextQuantity = rawQuantity === undefined ? item.quantity : Number(rawQuantity)
      if (!Number.isInteger(nextQuantity) || nextQuantity < 1) {
        return NextResponse.json(
          { error: `Invalid quantity for ${item.medicine.medicine_name}` },
          { status: 400 }
        )
      }
      normalizedQuantities.set(item.id, nextQuantity)
    }

    const updated = await prisma.$transaction(async (tx) => {
      let newTotalAmount = 0
      const changes: Record<string, { old: string | number; new: string | number }> = {}

      for (const item of sale.items) {
        const oldQuantity = item.quantity
        const newQuantity = normalizedQuantities.get(item.id) ?? oldQuantity
        const quantityDiff = newQuantity - oldQuantity

        if (quantityDiff > 0) {
          const currentMedicine = await tx.medicine.findUnique({
            where: { id: item.medicine_id },
            select: { quantity_in_stock: true },
          })

          if (!currentMedicine || currentMedicine.quantity_in_stock < quantityDiff) {
            throw new Error(`Insufficient stock for ${item.medicine.medicine_name}`)
          }

          await tx.medicine.update({
            where: { id: item.medicine_id },
            data: {
              quantity_in_stock: {
                decrement: quantityDiff,
              },
            },
          })
        } else if (quantityDiff < 0) {
          await tx.medicine.update({
            where: { id: item.medicine_id },
            data: {
              quantity_in_stock: {
                increment: Math.abs(quantityDiff),
              },
            },
          })
        }

        if (quantityDiff !== 0) {
          await tx.saleItem.update({
            where: { id: item.id },
            data: { quantity: newQuantity },
          })

          changes[`${item.medicine.medicine_name} quantity`] = {
            old: oldQuantity,
            new: newQuantity,
          }
        }

        newTotalAmount += item.price * newQuantity
      }

      const newFinalAmount = Math.max(newTotalAmount - sale.discount_amount, 0)

      if (sale.total_amount !== newTotalAmount) {
        changes.total_amount = {
          old: sale.total_amount,
          new: newTotalAmount,
        }
      }

      if (sale.final_amount !== newFinalAmount) {
        changes.final_amount = {
          old: sale.final_amount,
          new: newFinalAmount,
        }
      }

      const updatedSale = await tx.sale.update({
        where: { id: saleId },
        data: {
          total_amount: newTotalAmount,
          final_amount: newFinalAmount,
        },
      })

      if (Object.keys(changes).length > 0) {
        await tx.medicineAuditLog.create({
          data: {
            medicine_id: null,
            medicine_name: `Sale #${sale.id}`,
            action: 'EDIT',
            user_type: 'boss',
            changes: JSON.stringify(changes),
          },
        })
      }

      return updatedSale
    })

    return NextResponse.json({
      success: true,
      totalAmount: updated.total_amount,
      finalAmount: updated.final_amount,
    })
  } catch (error) {
    console.error('Error updating sale:', error)
    const message = error instanceof Error ? error.message : 'Failed to update sale'
    const status = message.includes('Insufficient stock') ? 400 : 500
    return NextResponse.json({ error: message }, { status })
  }
}

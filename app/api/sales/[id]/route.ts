import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { getAuditActorLabel } from '@/lib/audit'

type BatchStockRecord = {
  id: number
  quantity_remaining: number
  quantity_received: number
}

async function getActiveBatchesForMedicine(tx: any, medicineId: number) {
  return tx.batch.findMany({
    where: {
      medicine_id: medicineId,
      is_active: true,
      quantity_remaining: { gt: 0 },
    },
    orderBy: [{ expiry_date: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      quantity_remaining: true,
      quantity_received: true,
    },
  }) as Promise<BatchStockRecord[]>
}

async function consumeBatchStock(tx: any, medicineId: number, quantity: number) {
  const batches = await getActiveBatchesForMedicine(tx, medicineId)
  let remaining = quantity
  let firstBatchId: number | null = null

  for (const batch of batches) {
    if (remaining <= 0) break

    const take = Math.min(batch.quantity_remaining, remaining)
    if (take <= 0) continue

    if (firstBatchId === null) {
      firstBatchId = batch.id
    }

    await tx.batch.update({
      where: { id: batch.id },
      data: {
        quantity_remaining: {
          decrement: take,
        },
      },
    })

    remaining -= take
  }

  if (remaining > 0) {
    throw new Error('Insufficient batch stock')
  }

  return firstBatchId
}

async function restoreBatchStock(tx: any, medicineId: number, quantity: number) {
  const batches = await getActiveBatchesForMedicine(tx, medicineId)
  let remaining = quantity

  for (const batch of batches) {
    if (remaining <= 0) break

    const availableSpace = batch.quantity_received - batch.quantity_remaining
    if (availableSpace <= 0) continue

    const restore = Math.min(availableSpace, remaining)

    await tx.batch.update({
      where: { id: batch.id },
      data: {
        quantity_remaining: {
          increment: restore,
        },
      },
    })

    remaining -= restore
  }

  if (remaining > 0) {
    throw new Error('Unable to restore batch stock')
  }
}

function parseSaleId(rawId: string) {
  const saleId = parseInt(rawId, 10)
  return Number.isInteger(saleId) ? saleId : null
}

export async function DELETE(
  request: NextRequest,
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
    const actorLabel = getAuditActorLabel(request)

    await prisma.$transaction(async (tx) => {
      for (const item of sale.items) {
        await restoreBatchStock(tx, item.medicine_id, item.quantity)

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
          user_type: actorLabel,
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
  const actorLabel = getAuditActorLabel(request)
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
            include: {
              batches: {
                where: { is_active: true },
                select: { quantity_remaining: true },
              },
            },
          })

          if (!currentMedicine || currentMedicine.quantity_in_stock < quantityDiff) {
            throw new Error(`Insufficient stock for ${item.medicine.medicine_name}`)
          }

          const availableBatchStock = currentMedicine.batches.reduce(
            (sum, batch) => sum + batch.quantity_remaining,
            0
          )

          if (availableBatchStock < quantityDiff) {
            throw new Error(`Insufficient batch stock for ${item.medicine.medicine_name}`)
          }

          await consumeBatchStock(tx, item.medicine_id, quantityDiff)

          await tx.medicine.update({
            where: { id: item.medicine_id },
            data: {
              quantity_in_stock: {
                decrement: quantityDiff,
              },
            },
          })
        } else if (quantityDiff < 0) {
          await restoreBatchStock(tx, item.medicine_id, Math.abs(quantityDiff))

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
            user_type: actorLabel,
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

import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { getAuditActorLabel } from '@/lib/audit'
import { parsePromotionRule } from '@/lib/promotions'
import { requireManager } from '@/lib/server-auth'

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

async function getActiveBatchesForRestore(tx: any, medicineId: number) {
  return tx.batch.findMany({
    where: {
      medicine_id: medicineId,
      is_active: true,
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

    // Decrement remaining quantity and archive batch if it reaches zero
    const newRemaining = batch.quantity_remaining - take
    await tx.batch.update({
      where: { id: batch.id },
      data: {
        quantity_remaining: {
          decrement: take,
        },
        ...(newRemaining === 0 ? { is_active: false } : {}),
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
  const batches = await getActiveBatchesForRestore(tx, medicineId)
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
    return false
  }

  return true
}

async function restoreMedicineOnlyStock(tx: any, medicineId: number, quantity: number) {
  await tx.medicine.update({
    where: { id: medicineId },
    data: {
      quantity_in_stock: {
        increment: quantity,
      },
    },
  })
}

async function restoreBatchStockById(tx: any, batchId: number, quantity: number) {
  const batch = await tx.batch.findFirst({
    where: {
      id: batchId,
    },
    select: {
      id: true,
      quantity_remaining: true,
      quantity_received: true,
    },
  }) as BatchStockRecord | null

  if (!batch) {
    throw new Error('Batch not found for stock restoration')
  }

  const availableSpace = batch.quantity_received - batch.quantity_remaining
  if (availableSpace < quantity) {
    throw new Error('Unable to restore batch stock')
  }

  await tx.batch.update({
    where: { id: batch.id },
    data: {
      quantity_remaining: {
        increment: quantity,
      },
      // Reactivate archived batch if we're restoring stock into it
      is_active: true,
    },
  })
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
    const access = requireManager(request)
    if (access.response) return access.response

    const saleId = parseSaleId(params.id)
    if (!saleId) {
      return NextResponse.json({ error: 'Invalid sale id' }, { status: 400 })
    }

    const body = await request.json().catch(() => ({}))
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : ''
    if (reason.length < 3) {
      return NextResponse.json({ error: 'Void reason is required' }, { status: 400 })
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

    if ((sale as any).status === 'VOIDED') {
      return NextResponse.json({ error: 'Sale is already voided' }, { status: 400 })
    }

    const itemSummary = sale.items
      .map((item) => `${item.medicine.medicine_name} x${item.quantity}`)
      .join(', ')
    const actorLabel = getAuditActorLabel(request)

    await prisma.$transaction(async (tx) => {
      for (const item of sale.items) {
        const stockQty = (item as any).stock_quantity ?? item.quantity

        if (item.batch_id) {
          await restoreBatchStockById(tx, item.batch_id, stockQty)
        } else {
          const restored = await restoreBatchStock(tx, item.medicine_id, stockQty)
          if (!restored) {
            await restoreMedicineOnlyStock(tx, item.medicine_id, stockQty)
          }
        }

        if (item.batch_id) {
          await tx.medicine.update({
            where: { id: item.medicine_id },
            data: {
              quantity_in_stock: {
                increment: stockQty,
              },
            },
          })
        }
      }

      await tx.sale.update({
        where: { id: saleId },
        data: ({
          status: 'VOIDED',
          void_reason: reason,
          voided_at: new Date(),
          voided_by_user_id: access.actor.id,
        } as any),
      })

      await tx.medicineAuditLog.create({
        data: {
          medicine_id: null,
          medicine_name: `Sale #${sale.id}`,
          action: 'VOID',
          user_type: actorLabel,
          changes: JSON.stringify({
            status: { old: (sale as any).status ?? 'COMPLETED', new: 'VOIDED' },
            void_reason: { old: '', new: reason },
            total_amount: { old: sale.total_amount, new: sale.total_amount },
            final_amount: { old: sale.final_amount, new: sale.final_amount },
            payment_method: { old: sale.payment_method, new: sale.payment_method },
            pharmacist_name: { old: sale.pharmacist_name, new: sale.pharmacist_name },
            items: { old: itemSummary || 'No items', new: 'Stock restored' },
          }),
        },
      })
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error voiding sale:', error)
    return NextResponse.json({ error: 'Failed to void sale' }, { status: 500 })
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const access = requireManager(request)
    if (access.response) return access.response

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

    if ((sale as any).status === 'VOIDED') {
      return NextResponse.json({ error: 'Voided sales cannot be edited' }, { status: 400 })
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

        // Determine old and new physical stock quantities
        const oldStockQty = (item as any).stock_quantity ?? item.quantity
        let newStockQty = newQuantity

        if (item.batch_id) {
          const target = await tx.promotionTarget.findFirst({
            where: { batch_id: item.batch_id },
            include: { promotion: true },
          })

          if (target?.promotion) {
            const rule = parsePromotionRule(target.promotion.rule)
            const buyQ = Number(rule.buyQuantity || 1)
            const getQ = Number(rule.getQuantity || 0)
            const perBundle = buyQ + getQ
            newStockQty = newQuantity * perBundle
          } else {
            newStockQty = newQuantity
          }
        } else {
          newStockQty = newQuantity
        }

        const stockDiff = newStockQty - oldStockQty

        if (stockDiff > 0) {
          const currentMedicine = await tx.medicine.findUnique({
            where: { id: item.medicine_id },
            select: {
              id: true,
              medicine_name: true,
              quantity_in_stock: true,
            },
          })

          const activeBatches = await getActiveBatchesForMedicine(tx, item.medicine_id)

          if (!currentMedicine || currentMedicine.quantity_in_stock < stockDiff) {
            throw new Error(`Insufficient stock for ${item.medicine.medicine_name}`)
          }

          const availableBatchStock = activeBatches.reduce(
            (sum, batch) => sum + batch.quantity_remaining,
            0
          )

          if (availableBatchStock <= 0) {
            throw new Error(`No active batch stock for ${item.medicine.medicine_name}. Add a batch before selling more.`)
          }

          if (availableBatchStock < stockDiff) {
            throw new Error(`Insufficient batch stock for ${item.medicine.medicine_name}`)
          }

          await consumeBatchStock(tx, item.medicine_id, stockDiff)

          await tx.medicine.update({
            where: { id: item.medicine_id },
            data: {
              quantity_in_stock: {
                decrement: stockDiff,
              },
            },
          })
        } else if (stockDiff < 0) {
          await restoreBatchStock(tx, item.medicine_id, Math.abs(stockDiff))

          await tx.medicine.update({
            where: { id: item.medicine_id },
            data: {
              quantity_in_stock: {
                increment: Math.abs(stockDiff),
              },
            },
          })
        }

        if (quantityDiff !== 0 || newStockQty !== oldStockQty) {
          await tx.saleItem.update({
            where: { id: item.id },
            // cast to any because Prisma client types need to be regenerated after schema changes
            data: ({ quantity: newQuantity, stock_quantity: newStockQty } as any),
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
    const status = message.includes('Insufficient stock') || message.includes('Unable to restore') ? 400 : 500
    return NextResponse.json({ error: message }, { status })
  }
}

import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { getAuditActorLabel } from '@/lib/audit'
import { requireManager } from '@/lib/server-auth'
import {
  StockError,
  adjustMedicineStock,
  consumeBatchById,
  consumeFefoStock,
  getActivePromotedBatchIds,
  restoreAllocations,
  restoreBatchById,
  restoreFefoStock,
  type BatchAllocation,
} from '@/lib/batch-stock'

function parseSaleId(rawId: string) {
  const saleId = parseInt(rawId, 10)
  return Number.isInteger(saleId) ? saleId : null
}

function loadSale(saleId: number) {
  return prisma.sale.findUnique({
    where: { id: saleId },
    include: {
      items: {
        include: {
          medicine: { select: { medicine_name: true } },
          batches: { select: { batch_id: true, quantity: true }, orderBy: { id: 'asc' } },
        },
      },
    },
  })
}

type SaleLine = {
  id: number
  medicine_id: number
  batch_id: number | null
  batches: BatchAllocation[]
}

/** Replaces a sale line's batch records, one row per batch. */
async function saveAllocations(tx: Prisma.TransactionClient, saleItemId: number, allocations: BatchAllocation[]) {
  const merged = new Map<number, number>()
  for (const allocation of allocations) {
    merged.set(allocation.batch_id, (merged.get(allocation.batch_id) ?? 0) + allocation.quantity)
  }

  await tx.saleItemBatch.deleteMany({ where: { sale_item_id: saleItemId } })
  for (const [batchId, quantity] of Array.from(merged)) {
    if (quantity > 0) {
      await tx.saleItemBatch.create({ data: { sale_item_id: saleItemId, batch_id: batchId, quantity } })
    }
  }
}

/**
 * Puts sold units back. Sales that recorded their batches return each unit to
 * the batch it came from. Older sales return to the batch on the sale line,
 * or oldest-expiry first when that batch is full.
 */
async function restoreItemStock(tx: Prisma.TransactionClient, item: SaleLine, quantity: number) {
  if (item.batches.length > 0) {
    const left = await restoreAllocations(tx, item.medicine_id, item.batches, quantity)
    await saveAllocations(tx, item.id, left)
  } else if (item.batch_id) {
    try {
      await restoreBatchById(tx, item.batch_id, quantity)
    } catch (error) {
      if (!(error instanceof StockError)) throw error
      await restoreFefoStock(tx, item.medicine_id, quantity)
    }
  } else {
    await restoreFefoStock(tx, item.medicine_id, quantity)
  }

  await adjustMedicineStock(tx, item.medicine_id, quantity)
}

export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const access = await requireManager(request)
    if (access.response) return access.response

    const saleId = parseSaleId(params.id)
    if (!saleId) return NextResponse.json({ error: 'Invalid sale id' }, { status: 400 })

    const body = await request.json().catch(() => ({}))
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : ''
    if (reason.length < 3) {
      return NextResponse.json({ error: 'Void reason is required' }, { status: 400 })
    }

    const sale = await loadSale(saleId)
    if (!sale) return NextResponse.json({ error: 'Sale not found' }, { status: 404 })
    if (sale.status === 'VOIDED') {
      return NextResponse.json({ error: 'Sale is already voided' }, { status: 400 })
    }

    const itemSummary = sale.items.map((item) => `${item.medicine.medicine_name} x${item.quantity}`).join(', ')
    const actorLabel = getAuditActorLabel(request)

    await prisma.$transaction(async (tx) => {
      for (const item of sale.items) {
        await restoreItemStock(tx, item, item.stock_quantity ?? item.quantity)
      }

      await tx.sale.update({
        where: { id: saleId },
        data: {
          status: 'VOIDED',
          void_reason: reason,
          voided_at: new Date(),
          voided_by_user_id: access.actor.id,
        },
      })

      await tx.medicineAuditLog.create({
        data: {
          medicine_id: null,
          medicine_name: `Sale #${sale.id}`,
          action: 'VOID',
          user_type: actorLabel,
          changes: JSON.stringify({
            status: { old: sale.status, new: 'VOIDED' },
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

export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const access = await requireManager(request)
    if (access.response) return access.response

    const saleId = parseSaleId(params.id)
    if (!saleId) return NextResponse.json({ error: 'Invalid sale id' }, { status: 400 })

    const body = await request.json()
    const quantities = body?.quantities as Record<string, number> | undefined
    if (!quantities || typeof quantities !== 'object') {
      return NextResponse.json({ error: 'Invalid quantities payload' }, { status: 400 })
    }

    const sale = await loadSale(saleId)
    if (!sale) return NextResponse.json({ error: 'Sale not found' }, { status: 404 })
    if (sale.status === 'VOIDED') {
      return NextResponse.json({ error: 'Voided sales cannot be edited' }, { status: 400 })
    }

    const normalizedQuantities = new Map<number, number>()
    for (const item of sale.items) {
      const rawQuantity = quantities[String(item.id)]
      const nextQuantity = rawQuantity === undefined ? item.quantity : Number(rawQuantity)
      if (!Number.isInteger(nextQuantity) || nextQuantity < 1) {
        return NextResponse.json({ error: `Invalid quantity for ${item.medicine.medicine_name}` }, { status: 400 })
      }
      normalizedQuantities.set(item.id, nextQuantity)
    }

    const actorLabel = getAuditActorLabel(request)
    const updated = await prisma.$transaction(async (tx) => {
      let newTotalAmount = 0
      const changes: Record<string, { old: string | number; new: string | number }> = {}

      for (const item of sale.items) {
        const oldQuantity = item.quantity
        const newQuantity = normalizedQuantities.get(item.id) ?? oldQuantity
        const oldStockQty = item.stock_quantity ?? oldQuantity
        // Keep the units-per-sale ratio recorded at sale time (e.g. buy 1 take 1 = 2).
        const unitsPerSale = oldQuantity > 0 && oldStockQty % oldQuantity === 0 ? oldStockQty / oldQuantity : 1
        const newStockQty = newQuantity * unitsPerSale
        const stockDiff = newStockQty - oldStockQty

        if (stockDiff > 0) {
          const medicine = await tx.medicine.findUnique({
            where: { id: item.medicine_id },
            select: { quantity_in_stock: true },
          })
          if (!medicine || medicine.quantity_in_stock < stockDiff) {
            throw new StockError(`Only ${medicine?.quantity_in_stock ?? 0} more of ${item.medicine.medicine_name} in stock.`)
          }

          try {
            let added: BatchAllocation[]
            const promoBatchIds = await getActivePromotedBatchIds(tx, item.medicine_id)
            const fromBatch = item.batch_id
              ? await tx.batch.findUnique({ where: { id: item.batch_id }, select: { quantity_remaining: true, is_active: true } })
              : null
            // Add from the line's own batch while it has stock. A promo batch must
            // supply the units itself; otherwise the next batches by expiry are used.
            if (item.batch_id && (promoBatchIds.includes(item.batch_id) || (fromBatch?.is_active && fromBatch.quantity_remaining >= stockDiff))) {
              await consumeBatchById(tx, item.batch_id, stockDiff)
              added = [{ batch_id: item.batch_id, quantity: stockDiff }]
            } else {
              const consumed = await consumeFefoStock(tx, item.medicine_id, stockDiff, {
                excludedBatchIds: promoBatchIds,
                archiveEmpty: true,
              })
              added = consumed.allocations
            }
            // Only sales that already record their batches keep recording them.
            if (item.batches.length > 0) await saveAllocations(tx, item.id, [...item.batches, ...added])
          } catch (error) {
            if (error instanceof StockError) {
              throw new StockError(`Insufficient batch stock for ${item.medicine.medicine_name}`)
            }
            throw error
          }

          await adjustMedicineStock(tx, item.medicine_id, -stockDiff)
        } else if (stockDiff < 0) {
          await restoreItemStock(tx, item, -stockDiff)
        }

        if (newQuantity !== oldQuantity) {
          await tx.saleItem.update({
            where: { id: item.id },
            data: { quantity: newQuantity, stock_quantity: newStockQty },
          })
          changes[`${item.medicine.medicine_name} quantity`] = { old: oldQuantity, new: newQuantity }
        }

        newTotalAmount += item.price * newQuantity
      }

      const newFinalAmount = Math.max(newTotalAmount - sale.discount_amount, 0)
      if (sale.total_amount !== newTotalAmount) {
        changes.total_amount = { old: sale.total_amount, new: newTotalAmount }
      }
      if (sale.final_amount !== newFinalAmount) {
        changes.final_amount = { old: sale.final_amount, new: newFinalAmount }
      }

      // The money side of an edit: a higher total means more was collected, a lower one means money was
      // given back. Cash sales keep received/change in step so the drawer count matches; every edit logs it.
      const difference = Math.round((newFinalAmount - sale.final_amount) * 100) / 100
      const moneyUpdate: { amount_received?: number; change_amount?: number } = {}
      if (difference > 0) {
        changes.collected_more = { old: 0, new: difference }
        if (sale.amount_received !== null) {
          moneyUpdate.amount_received = sale.amount_received + difference
          changes.amount_received = { old: sale.amount_received, new: moneyUpdate.amount_received }
        }
      } else if (difference < 0) {
        changes.given_back = { old: 0, new: -difference }
        if (sale.amount_received !== null) {
          moneyUpdate.change_amount = (sale.change_amount ?? 0) - difference
          changes.change_amount = { old: sale.change_amount ?? 0, new: moneyUpdate.change_amount }
        }
      }

      const updatedSale = await tx.sale.update({
        where: { id: saleId },
        data: { total_amount: newTotalAmount, final_amount: newFinalAmount, ...moneyUpdate },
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
    if (error instanceof StockError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error('Error updating sale:', error)
    return NextResponse.json({ error: 'Failed to update sale' }, { status: 500 })
  }
}

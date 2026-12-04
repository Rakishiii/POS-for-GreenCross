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
  restoreBatchById,
  restoreFefoStock,
} from '@/lib/batch-stock'

function parseSaleId(rawId: string) {
  const saleId = parseInt(rawId, 10)
  return Number.isInteger(saleId) ? saleId : null
}

function loadSale(saleId: number) {
  return prisma.sale.findUnique({
    where: { id: saleId },
    include: { items: { include: { medicine: { select: { medicine_name: true } } } } },
  })
}

/**
 * Puts sold units back. Units go to the batch recorded on the sale line; if a
 * sale drew from several batches and the first one is full, the rest goes
 * back oldest-expiry first.
 */
async function restoreItemStock(
  tx: Prisma.TransactionClient,
  item: { medicine_id: number; batch_id: number | null },
  quantity: number
) {
  if (item.batch_id) {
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
            throw new StockError(`Insufficient stock for ${item.medicine.medicine_name}`)
          }

          try {
            if (item.batch_id) {
              await consumeBatchById(tx, item.batch_id, stockDiff)
            } else {
              await consumeFefoStock(tx, item.medicine_id, stockDiff, { archiveEmpty: true })
            }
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

      const updatedSale = await tx.sale.update({
        where: { id: saleId },
        data: { total_amount: newTotalAmount, final_amount: newFinalAmount },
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

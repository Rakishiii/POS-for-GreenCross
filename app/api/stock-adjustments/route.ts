import { prisma } from '@/lib/prisma'
import { StockError, syncMedicineFromBatches } from '@/lib/batch-stock'
import { getAuditActorLabel } from '@/lib/audit'
import { MAX_STOCK_QUANTITY, parseIntegerInRange, sanitizeString } from '@/lib/validation'
import { requireManager } from '@/lib/server-auth'
import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
export const revalidate = 0

function parseId(input: unknown, label: string) {
  const value = Number(input)
  if (!Number.isInteger(value) || value <= 0) {
    return { error: `${label} is required.` }
  }
  return { value }
}

function parseQuantityChange(input: unknown) {
  const value =
    typeof input === 'number'
      ? input
      : typeof input === 'string' && input.trim() !== ''
        ? Number(input)
        : NaN

  if (!Number.isInteger(value)) {
    return { error: 'Quantity change must be a whole number.' }
  }

  if (value === 0) {
    return { error: 'Quantity change cannot be zero.' }
  }

  if (Math.abs(value) > MAX_STOCK_QUANTITY) {
    return { error: `Quantity change is too high. Maximum allowed is ${MAX_STOCK_QUANTITY.toLocaleString()}.` }
  }

  return { value }
}

export async function GET(request: NextRequest) {
  try {
    const access = await requireManager(request)
    if (access.response) return access.response

    const adjustments = await prisma.stockAdjustment.findMany({
      orderBy: { created_at: 'desc' },
      take: 100,
      include: {
        medicine: {
          select: {
            id: true,
            medicine_name: true,
          },
        },
        batch: {
          select: {
            id: true,
            batch_number: true,
            expiry_date: true,
          },
        },
      },
    })

    const response = NextResponse.json(adjustments)
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
    return response
  } catch (error) {
    console.error('Error loading stock adjustments:', error)
    return NextResponse.json({ error: 'Failed to load stock adjustments' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const access = await requireManager(request)
    if (access.response) return access.response

    const body = await request.json()
    const medicineId = parseId(body?.medicine_id, 'Medicine')
    if ('error' in medicineId) {
      return NextResponse.json({ error: medicineId.error }, { status: 400 })
    }

    const batchId = parseId(body?.batch_id, 'Batch')
    if ('error' in batchId) {
      return NextResponse.json({ error: batchId.error }, { status: 400 })
    }

    const adjustmentType = body?.adjustment_type === 'ADJUST' ? 'ADJUST' : 'SET_COUNT'
    const reason = sanitizeString(body?.reason)
    const notes = sanitizeString(body?.notes)

    if (!reason) {
      return NextResponse.json({ error: 'Reason is required for stock adjustment.' }, { status: 400 })
    }

    const existingBatch = await prisma.batch.findUnique({
      where: { id: batchId.value },
      include: {
        medicine: {
          select: {
            id: true,
            medicine_name: true,
            quantity_in_stock: true,
            is_active: true,
          },
        },
      },
    })

    if (!existingBatch || !existingBatch.medicine?.is_active) {
      return NextResponse.json({ error: 'Batch not found for an active medicine.' }, { status: 404 })
    }

    if (existingBatch.medicine_id !== medicineId.value) {
      return NextResponse.json({ error: 'Selected batch does not belong to the selected medicine.' }, { status: 400 })
    }

    let requestedChange = 0
    let requestedCount = 0

    if (adjustmentType === 'ADJUST') {
      const parsedChange = parseQuantityChange(body?.quantity_change)
      if ('error' in parsedChange) {
        return NextResponse.json({ error: parsedChange.error }, { status: 400 })
      }
      requestedChange = parsedChange.value
    } else {
      const parsedQuantity = parseIntegerInRange(body?.new_batch_quantity, 'New batch quantity')
      if ('error' in parsedQuantity) {
        return NextResponse.json({ error: parsedQuantity.error }, { status: 400 })
      }
      requestedCount = parsedQuantity.value
    }

    const actorLabel = getAuditActorLabel(request)

    // Quantities are read inside the transaction so a sale made on another terminal
    // in the meantime is counted instead of being overwritten.
    const result = await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findUnique({
        where: { id: batchId.value },
        select: { quantity_remaining: true, quantity_received: true },
      })
      const medicine = await tx.medicine.findUnique({
        where: { id: medicineId.value },
        select: { quantity_in_stock: true },
      })
      if (!batch || !medicine) throw new StockError('Batch not found for an active medicine.')

      const oldBatchQuantity = batch.quantity_remaining
      const oldMedicineStock = medicine.quantity_in_stock
      const newBatchQuantity = adjustmentType === 'ADJUST' ? oldBatchQuantity + requestedChange : requestedCount

      if (newBatchQuantity < 0) {
        throw new StockError('Adjusted quantity cannot be below zero.')
      }
      if (newBatchQuantity > batch.quantity_received) {
        throw new StockError(
          'Adjusted remaining quantity cannot be greater than quantity received. Use Add Batch for newly received stock, or edit the batch received quantity first.'
        )
      }
      if (newBatchQuantity === oldBatchQuantity) {
        throw new StockError('No stock quantity change was entered.')
      }

      const otherActiveQuantity = await tx.batch.aggregate({
        where: {
          medicine_id: medicineId.value,
          is_active: true,
          id: { not: batchId.value },
        },
        _sum: { quantity_remaining: true },
      })
      const nextTotalStock = (otherActiveQuantity._sum.quantity_remaining || 0) + newBatchQuantity
      if (nextTotalStock > MAX_STOCK_QUANTITY) {
        throw new StockError(
          `Total stock would become ${nextTotalStock.toLocaleString()}, above the ${MAX_STOCK_QUANTITY.toLocaleString()} limit.`
        )
      }

      const quantityChange = newBatchQuantity - oldBatchQuantity

      const savedBatch = await tx.batch.update({
        where: { id: batchId.value },
        data: {
          quantity_remaining: newBatchQuantity,
          is_active: newBatchQuantity > 0,
        },
      })

      const newMedicineStock = await syncMedicineFromBatches(tx, medicineId.value)
      if (newMedicineStock === null) throw new Error('Medicine not found while syncing stock.')

      const adjustment = await tx.stockAdjustment.create({
        data: {
          medicine_id: medicineId.value,
          batch_id: batchId.value,
          medicine_name: existingBatch.medicine.medicine_name,
          batch_number: existingBatch.batch_number,
          adjustment_type: adjustmentType,
          reason,
          notes: notes || null,
          old_batch_quantity: oldBatchQuantity,
          new_batch_quantity: newBatchQuantity,
          quantity_change: quantityChange,
          old_medicine_stock: oldMedicineStock,
          new_medicine_stock: newMedicineStock,
          user_id: access.actor.id,
          user_name: access.actor.name || null,
        },
      })

      await tx.medicineAuditLog.create({
        data: {
          medicine_id: medicineId.value,
          medicine_name: existingBatch.medicine.medicine_name,
          action: 'STOCK_ADJUSTMENT',
          user_type: actorLabel,
          changes: JSON.stringify({
            batch_id: batchId.value,
            batch_number: existingBatch.batch_number,
            reason: { old: '', new: reason },
            quantity_remaining: { old: oldBatchQuantity, new: newBatchQuantity },
            quantity_change: { old: 0, new: quantityChange },
            medicine_stock: { old: oldMedicineStock, new: newMedicineStock },
            notes: { old: '', new: notes || '' },
          }),
        },
      })

      return {
        adjustment,
        batch: savedBatch,
        medicine_stock: newMedicineStock,
      }
    })

    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    if (error instanceof StockError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error('Error creating stock adjustment:', error)
    const message = error instanceof Error ? error.message : 'Failed to create stock adjustment'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

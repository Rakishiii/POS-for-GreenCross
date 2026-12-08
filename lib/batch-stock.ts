import type { Prisma } from '@prisma/client'
import { isPromotionActive, parsePromotionRule } from '@/lib/promotions'
import { startOfToday } from '@/lib/dates'

// Shared stock helpers for sales, voids, sale edits, batch edits and stock
// adjustments. All functions expect to run inside a Prisma transaction.
type Tx = Prisma.TransactionClient

export class StockError extends Error {}

/** Units of one sale line taken from one batch. */
export type BatchAllocation = { batch_id: number; quantity: number }

const FEFO_ORDER: Prisma.BatchOrderByWithRelationInput[] = [{ expiry_date: 'asc' }, { id: 'asc' }]

/** A batch can be sold through its expiry date, and not after. */
export function isBatchExpired(expiryDate: Date, now = new Date()) {
  return expiryDate < startOfToday(now)
}

/** Active, unexpired batches with stock, oldest expiry first (FEFO). */
export function getSellableBatches(tx: Tx, medicineId: number, excludedBatchIds: number[] = []) {
  return tx.batch.findMany({
    where: {
      medicine_id: medicineId,
      is_active: true,
      quantity_remaining: { gt: 0 },
      expiry_date: { gte: startOfToday() },
      ...(excludedBatchIds.length > 0 ? { id: { notIn: excludedBatchIds } } : {}),
    },
    orderBy: FEFO_ORDER,
    select: { id: true, quantity_remaining: true, quantity_received: true, cost_price: true },
  })
}

/** Batch ids of this medicine that are reserved for a currently running promotion. */
export async function getActivePromotedBatchIds(tx: Tx, medicineId: number) {
  const targets = await tx.promotionTarget.findMany({
    where: { batch: { medicine_id: medicineId } },
    select: {
      batch_id: true,
      promotion: { select: { active: true, start_date: true, end_date: true } },
    },
  })

  return targets.filter((target) => isPromotionActive(target.promotion)).map((target) => target.batch_id)
}

/**
 * Physical units handed over per unit sold from this batch. A running
 * buy-X-take-Y promotion gives X + Y units per sale; anything else gives 1.
 */
export async function getBatchUnitsPerSale(tx: Tx, batchId: number) {
  const targets = await tx.promotionTarget.findMany({
    where: { batch_id: batchId },
    select: { promotion: { select: { type: true, rule: true, active: true, start_date: true, end_date: true } } },
  })

  const bogo = targets
    .map((target) => target.promotion)
    .find((promotion) => promotion.type === 'bogo' && isPromotionActive(promotion))

  if (!bogo) return 1

  const rule = parsePromotionRule(bogo.rule)
  const buy = Math.max(1, Number(rule.buyQuantity || 1))
  const get = Math.max(0, Number(rule.getQuantity || 0))
  return buy + get
}

/**
 * Takes stock from the oldest-expiring batches first. Returns the first batch
 * used (for its cost price) and how many units came from each batch.
 */
export async function consumeFefoStock(
  tx: Tx,
  medicineId: number,
  quantity: number,
  options: { excludedBatchIds?: number[]; archiveEmpty?: boolean } = {}
) {
  const batches = await getSellableBatches(tx, medicineId, options.excludedBatchIds)
  let remaining = quantity
  let firstBatch: { id: number; cost_price: number } | null = null
  const allocations: BatchAllocation[] = []

  for (const batch of batches) {
    if (remaining <= 0) break

    const take = Math.min(batch.quantity_remaining, remaining)
    if (take <= 0) continue
    if (!firstBatch) firstBatch = { id: batch.id, cost_price: batch.cost_price }

    await tx.batch.update({
      where: { id: batch.id },
      data: {
        quantity_remaining: { decrement: take },
        ...(options.archiveEmpty && batch.quantity_remaining === take ? { is_active: false } : {}),
      },
    })

    allocations.push({ batch_id: batch.id, quantity: take })
    remaining -= take
  }

  if (remaining > 0) {
    throw new StockError('Insufficient batch stock')
  }

  return { firstBatch, allocations }
}

/** Takes stock from one specific batch and archives it when it reaches zero. */
export async function consumeBatchById(tx: Tx, batchId: number, quantity: number) {
  const batch = await tx.batch.findUnique({
    where: { id: batchId },
    select: { id: true, quantity_remaining: true, is_active: true, cost_price: true, expiry_date: true },
  })

  if (!batch) throw new StockError('Target batch not found')
  if (isBatchExpired(batch.expiry_date)) throw new StockError('This batch has expired and cannot be sold.')
  if (!batch.is_active || batch.quantity_remaining < quantity) {
    throw new StockError('Insufficient batch stock')
  }

  await tx.batch.update({
    where: { id: batch.id },
    data: {
      quantity_remaining: { decrement: quantity },
      ...(batch.quantity_remaining === quantity ? { is_active: false } : {}),
    },
  })

  return batch
}

/** Returns stock to active batches (oldest expiry first) up to what each received. */
export async function restoreFefoStock(tx: Tx, medicineId: number, quantity: number) {
  const batches = await tx.batch.findMany({
    where: { medicine_id: medicineId, is_active: true },
    orderBy: FEFO_ORDER,
    select: { id: true, quantity_remaining: true, quantity_received: true },
  })
  let remaining = quantity

  for (const batch of batches) {
    if (remaining <= 0) break

    const space = batch.quantity_received - batch.quantity_remaining
    if (space <= 0) continue

    const restore = Math.min(space, remaining)
    await tx.batch.update({
      where: { id: batch.id },
      data: { quantity_remaining: { increment: restore } },
    })
    remaining -= restore
  }

  return remaining <= 0
}

/**
 * Gives back `quantity` units of a sale line to the batches they were taken
 * from, newest allocation first. A batch that was deleted or no longer has room
 * gets its share returned oldest-expiry first instead. Returns the allocations
 * still left on the sale line.
 */
export async function restoreAllocations(
  tx: Tx,
  medicineId: number,
  allocations: BatchAllocation[],
  quantity: number
) {
  const left = allocations.map((allocation) => ({ ...allocation }))
  let remaining = quantity
  let unplaced = 0

  for (let i = left.length - 1; i >= 0 && remaining > 0; i--) {
    const give = Math.min(left[i].quantity, remaining)
    if (give <= 0) continue
    try {
      await restoreBatchById(tx, left[i].batch_id, give)
    } catch (error) {
      if (!(error instanceof StockError)) throw error
      unplaced += give
    }
    left[i].quantity -= give
    remaining -= give
  }

  // Units beyond what was recorded (should not happen) go back like old sales did.
  unplaced += remaining
  if (unplaced > 0) await restoreFefoStock(tx, medicineId, unplaced)

  return left.filter((allocation) => allocation.quantity > 0)
}

/** Returns stock to a specific batch, reactivating it if it was archived. */
export async function restoreBatchById(tx: Tx, batchId: number, quantity: number) {
  const batch = await tx.batch.findUnique({
    where: { id: batchId },
    select: { id: true, quantity_remaining: true, quantity_received: true },
  })

  if (!batch) throw new StockError('Batch not found for stock restoration')
  if (batch.quantity_received - batch.quantity_remaining < quantity) {
    throw new StockError('Unable to restore batch stock')
  }

  await tx.batch.update({
    where: { id: batch.id },
    data: { quantity_remaining: { increment: quantity }, is_active: true },
  })
}

export function adjustMedicineStock(tx: Tx, medicineId: number, change: number) {
  return tx.medicine.update({
    where: { id: medicineId },
    data: { quantity_in_stock: change >= 0 ? { increment: change } : { decrement: -change } },
  })
}

/**
 * Recomputes a medicine's total stock, nearest expiry and live prices from its
 * active batches. Returns the new total, or null when the medicine is missing.
 */
export async function syncMedicineFromBatches(tx: Tx, medicineId: number) {
  const [activeBatches, medicine] = await Promise.all([
    tx.batch.findMany({
      where: { medicine_id: medicineId, is_active: true },
      orderBy: { expiry_date: 'asc' },
      select: {
        quantity_remaining: true,
        expiry_date: true,
        cost_price: true,
        wholesaler_price: true,
        reseller_price: true,
        selling_price: true,
      },
    }),
    tx.medicine.findUnique({
      where: { id: medicineId },
      select: {
        expiry_date: true,
        cost_price: true,
        wholesaler_price: true,
        reseller_price: true,
        selling_price: true,
      },
    }),
  ])

  if (!medicine) return null

  const nearestBatch = activeBatches[0] ?? null
  const totalQuantity = activeBatches.reduce((sum, batch) => sum + batch.quantity_remaining, 0)

  await tx.medicine.update({
    where: { id: medicineId },
    data: {
      quantity_in_stock: totalQuantity,
      expiry_date: nearestBatch?.expiry_date ?? medicine.expiry_date,
      cost_price: nearestBatch?.cost_price ?? medicine.cost_price,
      wholesaler_price: nearestBatch?.wholesaler_price ?? medicine.wholesaler_price,
      reseller_price: nearestBatch?.reseller_price ?? medicine.reseller_price,
      selling_price: nearestBatch?.selling_price ?? medicine.selling_price,
    },
  })

  return totalQuantity
}

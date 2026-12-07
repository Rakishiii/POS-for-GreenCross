import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

function sumBatchRemaining(batches) {
  return batches.reduce((sum, batch) => sum + batch.quantity_remaining, 0)
}

async function reconcileMedicine(tx, medicine) {
  const batches = medicine.batches
  if (batches.length === 0) {
    if (medicine.quantity_in_stock <= 0) return { adjusted: 0, created: 0 }

    // POS only sells from batches, so give the stock a batch (same shape as product edit's AUTO batch).
    await tx.batch.create({
      data: {
        medicine_id: medicine.id,
        batch_number: `AUTO-${medicine.id}`,
        expiry_date: medicine.expiry_date,
        supplier_id: medicine.supplier_id,
        cost_price: medicine.cost_price,
        wholesaler_price: medicine.wholesaler_price,
        reseller_price: medicine.reseller_price,
        selling_price: medicine.selling_price,
        quantity_received: medicine.quantity_in_stock,
        quantity_remaining: medicine.quantity_in_stock,
        notes: 'Auto-created by reconcile-batch-stock',
      },
    })
    return { adjusted: medicine.quantity_in_stock, created: 1 }
  }

  const batchTotal = sumBatchRemaining(batches)
  let delta = batchTotal - medicine.quantity_in_stock
  let adjusted = 0

  if (delta > 0) {
    for (const batch of batches) {
      if (delta <= 0) break

      const consume = Math.min(batch.quantity_remaining, delta)
      if (consume <= 0) continue

      await tx.batch.update({
        where: { id: batch.id },
        data: {
          quantity_remaining: {
            decrement: consume,
          },
        },
      })

      delta -= consume
      adjusted += consume
    }
  } else if (delta < 0) {
    delta = Math.abs(delta)

    for (const batch of batches) {
      if (delta <= 0) break

      const availableSpace = batch.quantity_received - batch.quantity_remaining
      if (availableSpace <= 0) continue

      const restore = Math.min(availableSpace, delta)
      await tx.batch.update({
        where: { id: batch.id },
        data: {
          quantity_remaining: {
            increment: restore,
          },
        },
      })

      delta -= restore
      adjusted += restore
    }

    // Old product-edit code raised the product total without touching batches, so
    // there may be no "received" room left; trust the product total and grow the first batch.
    if (delta > 0) {
      await tx.batch.update({
        where: { id: batches[0].id },
        data: {
          quantity_remaining: { increment: delta },
          quantity_received: { increment: delta },
        },
      })
      adjusted += delta
    }
  }

  const nearestBatch = batches[0]
  if (nearestBatch) {
    await tx.medicine.update({
      where: { id: medicine.id },
      data: {
        expiry_date: nearestBatch.expiry_date,
        cost_price: nearestBatch.cost_price,
        selling_price: nearestBatch.selling_price,
      },
    })
  }

  return { adjusted, created: 0 }
}

async function main() {
  console.log('[reconcile-batch-stock] Starting FEFO stock reconciliation...')

  const medicines = await prisma.medicine.findMany({
    where: { is_active: true },
    include: {
      batches: {
        where: { is_active: true },
        orderBy: [{ expiry_date: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          quantity_remaining: true,
          quantity_received: true,
          expiry_date: true,
          cost_price: true,
          selling_price: true,
        },
      },
    },
    orderBy: { id: 'asc' },
  })

  let medicinesAdjusted = 0
  let totalUnitsAdjusted = 0
  let batchesCreated = 0

  await prisma.$transaction(async (tx) => {
    for (const medicine of medicines) {
      const result = await reconcileMedicine(tx, medicine)
      if (result.adjusted > 0) {
        medicinesAdjusted += 1
        totalUnitsAdjusted += result.adjusted
      }
      batchesCreated += result.created
    }
  })

  console.log(
    `[reconcile-batch-stock] Done. Medicines adjusted: ${medicinesAdjusted}, units adjusted: ${totalUnitsAdjusted}, batches created for stock with no batch: ${batchesCreated}`
  )

  await prisma.$disconnect()
}

main().catch(async (error) => {
  console.error('[reconcile-batch-stock] Failed:', error)
  try {
    await prisma.$disconnect()
  } catch {}
  process.exit(1)
})
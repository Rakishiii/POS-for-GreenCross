import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

function sumBatchRemaining(batches) {
  return batches.reduce((sum, batch) => sum + batch.quantity_remaining, 0)
}

async function reconcileMedicine(tx, medicine) {
  const batches = medicine.batches
  if (batches.length === 0) {
    return { adjusted: 0, skipped: medicine.quantity_in_stock > 0 ? 1 : 0 }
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

  return { adjusted, skipped: 0 }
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
  let medicinesSkipped = 0

  await prisma.$transaction(async (tx) => {
    for (const medicine of medicines) {
      const result = await reconcileMedicine(tx, medicine)
      if (result.adjusted > 0) {
        medicinesAdjusted += 1
        totalUnitsAdjusted += result.adjusted
      }
      medicinesSkipped += result.skipped
    }
  })

  console.log(
    `[reconcile-batch-stock] Done. Medicines adjusted: ${medicinesAdjusted}, units adjusted: ${totalUnitsAdjusted}, medicines skipped without batches: ${medicinesSkipped}`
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
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const medicines = await prisma.medicine.findMany({
    where: { is_active: true },
    include: {
      batches: {
        where: { is_active: true },
        select: { id: true },
      },
    },
    orderBy: { id: 'asc' },
  })

  let createdCount = 0

  for (const medicine of medicines) {
    if (medicine.batches.length > 0) {
      continue
    }

    await prisma.$transaction(async (tx) => {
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
          notes: 'Backfilled from medicine entry',
        },
      })
    })

    createdCount += 1
  }

  console.log(`Created ${createdCount} batch record(s).`)
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
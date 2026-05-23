const { PrismaClient } = require('@prisma/client')
const fs = require('fs')
const path = require('path')
const prisma = new PrismaClient()

async function main() {
  const medicines = await prisma.medicine.findMany({
    where: { is_active: true },
    include: {
      batches: {
        where: { is_active: true },
        select: { id: true, batch_number: true, expiry_date: true },
      },
    },
    orderBy: { medicine_name: 'asc' },
  })

  const out = medicines.map((medicine) => ({
    id: medicine.id,
    name: medicine.medicine_name,
    expiry: medicine.expiry_date,
    quantity: medicine.quantity_in_stock,
    batches: medicine.batches,
  }))

  const outputPath = path.join(__dirname, 'active_medicines_batches.json')
  fs.writeFileSync(outputPath, JSON.stringify(out, null, 2))
  console.log('written to ' + outputPath)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
}).finally(() => prisma.$disconnect())

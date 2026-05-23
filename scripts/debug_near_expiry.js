const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

async function main(){
  const batches = await prisma.batch.findMany({
    where: { expiry_date: { gte: new Date('2026-05-01'), lte: new Date('2026-06-30') } },
    select: {
      id: true,
      batch_number: true,
      expiry_date: true,
      is_active: true,
      quantity_received: true,
      quantity_remaining: true,
      medicine: { select: { id: true, medicine_name: true } },
      supplier: { select: { id: true, supplier_name: true } },
    },
  })
  console.log(JSON.stringify(batches, null, 2))
}

main().catch(e=>{console.error(e); process.exit(1)}).finally(()=>process.exit())

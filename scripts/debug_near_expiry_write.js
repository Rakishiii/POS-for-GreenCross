const { PrismaClient } = require('@prisma/client')
const fs = require('fs')
const path = require('path')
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
  const outPath = path.join(__dirname, 'debug_near_expiry_result.json')
  fs.writeFileSync(outPath, JSON.stringify(batches, null, 2))
  console.log('WROTE', outPath)
}

main().catch(e=>{console.error(e); process.exit(1)}).finally(()=>process.exit())

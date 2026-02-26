import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  // Clear existing data
  await prisma.saleItem.deleteMany()
  await prisma.sale.deleteMany()
  await prisma.medicine.deleteMany()

  // Create sample medicines
  const medicines = [
    {
      medicine_name: 'Paracetamol',
      generic_name: 'Acetaminophen',
      dosage_form: 'Tablet',
      strength: '500mg',
      selling_price: 5.50,
      quantity_in_stock: 500,
      expiry_date: new Date('2026-12-31'),
      reorder_level: 50,
      requires_prescription: false,
    },
    {
      medicine_name: 'Amoxicillin',
      generic_name: 'Amoxicillin',
      dosage_form: 'Capsule',
      strength: '500mg',
      selling_price: 15.00,
      quantity_in_stock: 200,
      expiry_date: new Date('2026-06-30'),
      reorder_level: 30,
      requires_prescription: true,
    },
    {
      medicine_name: 'Biogesic',
      generic_name: 'Paracetamol',
      dosage_form: 'Tablet',
      strength: '500mg',
      selling_price: 6.00,
      quantity_in_stock: 300,
      expiry_date: new Date('2026-08-15'),
      reorder_level: 40,
      requires_prescription: false,
    },
    {
      medicine_name: 'Ibuprofen',
      generic_name: 'Ibuprofen',
      dosage_form: 'Tablet',
      strength: '200mg',
      selling_price: 8.50,
      quantity_in_stock: 25,
      expiry_date: new Date('2026-10-20'),
      reorder_level: 30,
      requires_prescription: false,
    },
    {
      medicine_name: 'Cetirizine',
      generic_name: 'Cetirizine Hydrochloride',
      dosage_form: 'Tablet',
      strength: '10mg',
      selling_price: 7.00,
      quantity_in_stock: 150,
      expiry_date: new Date('2025-12-31'),
      reorder_level: 25,
      requires_prescription: false,
    },
    {
      medicine_name: 'Omeprazole',
      generic_name: 'Omeprazole',
      dosage_form: 'Capsule',
      strength: '20mg',
      selling_price: 12.00,
      quantity_in_stock: 100,
      expiry_date: new Date('2026-05-15'),
      reorder_level: 20,
      requires_prescription: true,
    },
    {
      medicine_name: 'Cough Syrup',
      generic_name: 'Dextromethorphan',
      dosage_form: 'Syrup',
      strength: '120ml',
      selling_price: 85.00,
      quantity_in_stock: 60,
      expiry_date: new Date('2025-09-30'),
      reorder_level: 15,
      requires_prescription: false,
    },
    {
      medicine_name: 'Metformin',
      generic_name: 'Metformin Hydrochloride',
      dosage_form: 'Tablet',
      strength: '500mg',
      selling_price: 10.00,
      quantity_in_stock: 18,
      expiry_date: new Date('2026-11-30'),
      reorder_level: 25,
      requires_prescription: true,
    },
  ]

  for (const medicine of medicines) {
    await prisma.medicine.create({
      data: medicine,
    })
  }

  console.log('Database seeded successfully!')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })

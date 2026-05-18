import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET() {
  try {
    const [suppliers, batches] = await Promise.all([
      prisma.supplier.findMany({
        orderBy: { supplier_name: 'asc' },
      }),
      prisma.batch.findMany({
        where: { is_active: true },
        orderBy: { expiry_date: 'asc' },
        include: {
          medicine: {
            select: {
              id: true,
              medicine_name: true,
              generic_name: true,
              generic_names: true,
              product_type: true,
              category: true,
              classification: true,
              cost_price: true,
              selling_price: true,
              quantity_in_stock: true,
              expiry_date: true,
            },
          },
        },
      }),
    ])

    const payload = suppliers.map((supplier) => {
      const suppliedBatches = batches.filter((batch) => batch.supplier_id === supplier.id)
      const suppliedMedicines = Array.from(
        suppliedBatches.reduce((byMedicine, batch) => {
          const existing = byMedicine.get(batch.medicine.id)
          const nearestExpiry =
            existing?.nearest_expiry_date &&
            new Date(existing.nearest_expiry_date).getTime() < batch.expiry_date.getTime()
              ? existing.nearest_expiry_date
              : batch.expiry_date

          byMedicine.set(batch.medicine.id, {
            ...batch.medicine,
            generic_names: batch.medicine.generic_names
              ? JSON.parse(batch.medicine.generic_names)
              : batch.medicine.generic_name
                ? [batch.medicine.generic_name]
                : [],
            batch_count: (existing?.batch_count ?? 0) + 1,
            total_quantity_received:
              (existing?.total_quantity_received ?? 0) + batch.quantity_received,
            total_quantity_remaining:
              (existing?.total_quantity_remaining ?? 0) + batch.quantity_remaining,
            nearest_expiry_date: nearestExpiry,
          })

          return byMedicine
        }, new Map<number, any>()).values()
      ).sort((a, b) => a.medicine_name.localeCompare(b.medicine_name))

      return {
        ...supplier,
        medicines: suppliedMedicines,
        batches: suppliedBatches.map((batch) => ({
          id: batch.id,
          batch_number: batch.batch_number,
          expiry_date: batch.expiry_date,
          cost_price: batch.cost_price,
          selling_price: batch.selling_price,
          quantity_received: batch.quantity_received,
          quantity_remaining: batch.quantity_remaining,
          notes: batch.notes,
          medicine: {
            ...batch.medicine,
            generic_names: batch.medicine.generic_names
              ? JSON.parse(batch.medicine.generic_names)
              : batch.medicine.generic_name
                ? [batch.medicine.generic_name]
                : [],
          },
        })),
      }
    })

    return NextResponse.json(payload)
  } catch (error) {
    console.error('Error fetching supplier overview:', error)
    return NextResponse.json({ error: 'Failed to fetch supplier overview' }, { status: 500 })
  }
}

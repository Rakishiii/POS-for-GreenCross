import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
export const revalidate = 0

function parseGenericNames(medicine: {
  generic_name: string | null
  generic_names: string | null
}) {
  if (medicine.generic_names) {
    try {
      const parsed = JSON.parse(medicine.generic_names)
      if (Array.isArray(parsed)) {
        return parsed
      }
    } catch {
      return medicine.generic_names
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
    }
  }

  return medicine.generic_name ? [medicine.generic_name] : []
}

export async function GET() {
  try {
    const [suppliers, batches, medicines] = await Promise.all([
      prisma.supplier.findMany({
        where: { is_active: true },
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
              wholesaler_price: true,
              reseller_price: true,
              selling_price: true,
              quantity_in_stock: true,
              expiry_date: true,
            },
          },
        },
      }),
      prisma.medicine.findMany({
        where: {
          is_active: true,
          supplier_id: { not: null },
        },
        orderBy: { medicine_name: 'asc' },
        select: {
          id: true,
          medicine_name: true,
          generic_name: true,
          generic_names: true,
          product_type: true,
          category: true,
          classification: true,
          cost_price: true,
          wholesaler_price: true,
          reseller_price: true,
          selling_price: true,
          quantity_in_stock: true,
          expiry_date: true,
          supplier_id: true,
        },
      }),
    ])

    const batchesBySupplier = new Map<number, typeof batches>()
    for (const batch of batches) {
      if (batch.supplier_id == null) continue

      const supplierId = batch.supplier_id
      const current = batchesBySupplier.get(supplierId) ?? []
      current.push(batch)
      batchesBySupplier.set(supplierId, current)
    }

    const medicinesBySupplier = new Map<number, typeof medicines>()
    for (const medicine of medicines) {
      if (medicine.supplier_id == null) continue

      const current = medicinesBySupplier.get(medicine.supplier_id) ?? []
      current.push(medicine)
      medicinesBySupplier.set(medicine.supplier_id, current)
    }

    const payload = suppliers.map((supplier) => {
      const suppliedBatches = batchesBySupplier.get(supplier.id) ?? []
      const suppliedMedicines = new Map<number, any>()

      for (const batch of suppliedBatches) {
        const existing = suppliedMedicines.get(batch.medicine.id)
        const nearestExpiry =
          existing?.nearest_expiry_date &&
          new Date(existing.nearest_expiry_date).getTime() < batch.expiry_date.getTime()
            ? existing.nearest_expiry_date
            : batch.expiry_date

        suppliedMedicines.set(batch.medicine.id, {
          ...batch.medicine,
          generic_names: parseGenericNames(batch.medicine),
          batch_count: (existing?.batch_count ?? 0) + 1,
          total_quantity_received:
            (existing?.total_quantity_received ?? 0) + batch.quantity_received,
          total_quantity_remaining:
            (existing?.total_quantity_remaining ?? 0) + batch.quantity_remaining,
          nearest_expiry_date: nearestExpiry,
        })
      }

      for (const medicine of medicinesBySupplier.get(supplier.id) ?? []) {
        if (suppliedMedicines.has(medicine.id)) continue

        suppliedMedicines.set(medicine.id, {
          ...medicine,
          generic_names: parseGenericNames(medicine),
          batch_count: 0,
          total_quantity_received: medicine.quantity_in_stock,
          total_quantity_remaining: medicine.quantity_in_stock,
          nearest_expiry_date: medicine.expiry_date,
        })
      }

      const suppliedMedicineList = Array.from(suppliedMedicines.values()).sort((a, b) =>
        a.medicine_name.localeCompare(b.medicine_name)
      )

      return {
        ...supplier,
        medicines: suppliedMedicineList,
        batches: suppliedBatches.map((batch) => ({
          id: batch.id,
          batch_number: batch.batch_number,
          expiry_date: batch.expiry_date,
          cost_price: batch.cost_price,
          wholesaler_price: batch.wholesaler_price,
          reseller_price: batch.reseller_price,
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

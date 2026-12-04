import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server-auth'

export const dynamic = 'force-dynamic'
export const revalidate = 0

function parseSupplierId(rawId: string) {
  const supplierId = parseInt(rawId, 10)
  return Number.isInteger(supplierId) ? supplierId : null
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const access = await requireAdmin(request)
    if (access.response) return access.response

    const supplierId = parseSupplierId(params.id)
    if (!supplierId) {
      return NextResponse.json({ error: 'Invalid supplier id' }, { status: 400 })
    }

    const result = await prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.findUnique({
        where: { id: supplierId },
        include: {
          batches: {
            where: { is_active: true },
            select: { medicine_id: true },
          },
          medicines: {
            select: { id: true },
          },
        },
      })

      if (!supplier) {
        return { notFound: true }
      }

      const affectedMedicineIds = Array.from(
        new Set([
          ...supplier.batches.map((batch) => batch.medicine_id),
          ...supplier.medicines.map((medicine) => medicine.id),
        ])
      )

      await tx.batch.updateMany({
        where: {
          supplier_id: supplierId,
          is_active: true,
        },
        data: {
          is_active: false,
        },
      })

      await tx.medicine.updateMany({
        where: { supplier_id: supplierId },
        data: { supplier_id: null },
      })

      for (const medicineId of affectedMedicineIds) {
        const activeBatches = await tx.batch.findMany({
          where: {
            medicine_id: medicineId,
            is_active: true,
          },
          orderBy: { expiry_date: 'desc' },
        })

        const latestBatch = activeBatches[0] ?? null
        const totalQuantity = activeBatches.reduce(
          (sum, batch) => sum + batch.quantity_remaining,
          0
        )

        if (!latestBatch) {
          // No active batches remain for this medicine. Keep the medicine record,
          // but set its stock to zero. Do NOT delete or deactivate the medicine.
          await tx.medicine.update({
            where: { id: medicineId },
            data: {
              is_active: true,
              quantity_in_stock: 0,
              supplier: { disconnect: true },
            },
          })
          continue
        }

        await tx.medicine.update({
          where: { id: medicineId },
          data: {
            is_active: true,
            quantity_in_stock: totalQuantity,
            expiry_date: latestBatch.expiry_date,
            cost_price: latestBatch.cost_price,
            selling_price: latestBatch.selling_price,
            supplier: { disconnect: true },
          },
        })
      }

      await tx.supplier.update({
        where: { id: supplierId },
        data: { is_active: false },
      })

      return {
        notFound: false,
        affectedMedicines: affectedMedicineIds.length,
      }
    })

    if (result.notFound) {
      return NextResponse.json({ error: 'Supplier not found' }, { status: 404 })
    }

    return NextResponse.json({ success: true, affectedMedicines: result.affectedMedicines })
  } catch (error) {
    console.error('Error deleting supplier:', error)
    return NextResponse.json({ error: 'Failed to delete supplier' }, { status: 500 })
  }
}

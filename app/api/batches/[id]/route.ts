import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { getAuditActorLabel } from '@/lib/audit'

function parseBatchId(rawId: string) {
  const batchId = parseInt(rawId, 10)
  return Number.isInteger(batchId) ? batchId : null
}

async function resolveSupplierId(data: any) {
  if (data.supplier_name && String(data.supplier_name).trim()) {
    const supplierName = String(data.supplier_name).trim()
    const existingSupplier = await prisma.supplier.findFirst({
      where: {
        supplier_name: supplierName,
        is_active: true,
      },
    })

    const supplier = existingSupplier ?? await prisma.supplier.create({
      data: {
        supplier_name: supplierName,
      },
    })

    return supplier.id
  }

  if (data.supplier_id !== undefined && data.supplier_id !== null && String(data.supplier_id).trim() !== '') {
    const supplierId = Number(data.supplier_id)
    if (!Number.isInteger(supplierId)) return null

    const activeSupplier = await prisma.supplier.findFirst({
      where: {
        id: supplierId,
        is_active: true,
      },
      select: { id: true },
    })

    return activeSupplier?.id ?? null
  }

  return null
}

async function syncMedicineFromBatches(medicineId: number) {
  const activeBatches = await prisma.batch.findMany({
    where: {
      medicine_id: medicineId,
      is_active: true,
    },
    orderBy: { expiry_date: 'asc' },
  })

  const nearestBatch = activeBatches[0] ?? null
  const totalQuantity = activeBatches.reduce(
    (sum: number, batch: { quantity_remaining: number }) => sum + batch.quantity_remaining,
    0
  )

  const medicine = await prisma.medicine.findUnique({
    where: { id: medicineId },
    select: {
      expiry_date: true,
      cost_price: true,
      selling_price: true,
    },
  })

  if (!medicine) {
    return
  }

  await prisma.medicine.update({
    where: { id: medicineId },
    data: {
      quantity_in_stock: totalQuantity,
      expiry_date: nearestBatch?.expiry_date ?? medicine.expiry_date,
      cost_price: nearestBatch?.cost_price ?? medicine.cost_price,
      selling_price: nearestBatch?.selling_price ?? medicine.selling_price,
    },
  })
}

export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const batchId = parseBatchId(params.id)
    if (!batchId) {
      return NextResponse.json({ error: 'Invalid batch id' }, { status: 400 })
    }

    const data = await request.json()
    const existingBatch = await prisma.batch.findUnique({
      where: { id: batchId },
    })

    if (!existingBatch) {
      return NextResponse.json({ error: 'Batch not found' }, { status: 404 })
    }

    const hasSupplierInput =
      data.supplier_name !== undefined || data.supplier_id !== undefined
    const supplierId = hasSupplierInput
      ? await resolveSupplierId(data)
      : existingBatch.supplier_id

    const updatedBatch = await prisma.batch.update({
      where: { id: batchId },
      data: {
        batch_number: data.batch_number ?? existingBatch.batch_number,
        expiry_date: data.expiry_date ? new Date(data.expiry_date) : existingBatch.expiry_date,
        supplier_id: supplierId,
        cost_price: data.cost_price !== undefined && data.cost_price !== null ? Number(data.cost_price) : existingBatch.cost_price,
        selling_price: data.selling_price !== undefined && data.selling_price !== null ? Number(data.selling_price) : existingBatch.selling_price,
        notes: data.notes !== undefined ? (data.notes || null) : existingBatch.notes,
      },
    })

    await syncMedicineFromBatches(updatedBatch.medicine_id)

    // Create an audit log entry for batch edits (so admins can see modifications)
    try {
      const actorLabel = getAuditActorLabel(request)

      const changes: any = {}
      if ((existingBatch.batch_number ?? '') !== (data.batch_number ?? existingBatch.batch_number)) {
        changes.batch_number = { old: existingBatch.batch_number, new: data.batch_number }
      }

      const oldExpiry = existingBatch.expiry_date ? existingBatch.expiry_date.toISOString().slice(0, 10) : null
      const newExpiry = data.expiry_date ? String(data.expiry_date) : oldExpiry
      if (oldExpiry !== newExpiry) {
        changes.expiry_date = { old: oldExpiry, new: newExpiry }
      }

      const oldSupplier = existingBatch.supplier_id ?? null
      const newSupplier = supplierId ?? null
      if (oldSupplier !== newSupplier) {
        changes.supplier_id = { old: oldSupplier, new: newSupplier }
      }

      if (existingBatch.cost_price !== (data.cost_price !== undefined && data.cost_price !== null ? Number(data.cost_price) : existingBatch.cost_price)) {
        changes.cost_price = { old: existingBatch.cost_price, new: data.cost_price }
      }

      if (existingBatch.selling_price !== (data.selling_price !== undefined && data.selling_price !== null ? Number(data.selling_price) : existingBatch.selling_price)) {
        changes.selling_price = { old: existingBatch.selling_price, new: data.selling_price }
      }

      const oldNotes = existingBatch.notes ?? null
      const newNotes = data.notes !== undefined ? (data.notes || null) : oldNotes
      if (oldNotes !== newNotes) {
        changes.notes = { old: oldNotes, new: newNotes }
      }

      if (Object.keys(changes).length > 0) {
        const medicine = await prisma.medicine.findUnique({ where: { id: updatedBatch.medicine_id }, select: { medicine_name: true } })

        await prisma.medicineAuditLog.create({
          data: {
            medicine_id: updatedBatch.medicine_id,
            medicine_name: medicine?.medicine_name ?? `Batch #${updatedBatch.batch_number}`,
            action: 'EDIT',
            user_type: actorLabel,
            changes: JSON.stringify(changes),
          },
        })
      }
    } catch (err) {
      console.error('Failed to create batch audit log:', err)
    }

    return NextResponse.json(updatedBatch)
  } catch (error) {
    console.error('Error updating batch:', error)
    return NextResponse.json({ error: 'Failed to update batch' }, { status: 500 })
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const batchId = parseBatchId(params.id)
    if (!batchId) {
      return NextResponse.json({ error: 'Invalid batch id' }, { status: 400 })
    }

    const existingBatch = await prisma.batch.findUnique({
      where: { id: batchId },
    })

    if (!existingBatch) {
      return NextResponse.json({ error: 'Batch not found' }, { status: 404 })
    }

    await prisma.batch.update({
      where: { id: batchId },
      data: {
        is_active: false,
      },
    })

    await syncMedicineFromBatches(existingBatch.medicine_id)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting batch:', error)
    return NextResponse.json({ error: 'Failed to delete batch' }, { status: 500 })
  }
}

import { prisma } from '@/lib/prisma'
import { syncMedicineFromBatches } from '@/lib/batch-stock'
import { NextRequest, NextResponse } from 'next/server'
import { requireManager } from '@/lib/server-auth'
import { getAuditActorLabel } from '@/lib/audit'
import { findDuplicateProduct } from '@/lib/duplicate-product'

type AuditChangeEntry = {
  old: unknown
  new: unknown
}

type AuditChanges = Record<string, AuditChangeEntry> & {
  deleted_medicine?: {
    name: string
    generic_name: string | null
    generic_names: string[] | null
    dosage_form: string
    strength: string
    category: string
    classification: string
    product_type: string
    cost_price: number
    wholesaler_price: number
    reseller_price: number
    selling_price: number
    quantity_in_stock: number
    expiry_date: string | null
    reorder_level: number
    requires_prescription: boolean
    supplier_id: number | null
    active_batch_ids?: number[]
  }
}

function parseChanges(changes: string): AuditChanges {
  try {
    return JSON.parse(changes) as AuditChanges
  } catch {
    return {}
  }
}

function asDateOrFallback(value: unknown) {
  if (!value) return new Date('9999-12-31')
  const parsed = new Date(String(value))
  return Number.isNaN(parsed.getTime()) ? new Date('9999-12-31') : parsed
}


// POS sells only from active batches, so stock restored here must live in a batch (same rule as product edit).
async function createAutoBatch(tx: any, medicineId: number, quantity: number, notes: string) {
  const medicine = await tx.medicine.findUnique({ where: { id: medicineId } })
  await tx.batch.create({
    data: {
      medicine_id: medicineId,
      batch_number: `AUTO-${medicineId}`,
      expiry_date: medicine.expiry_date,
      supplier_id: medicine.supplier_id,
      cost_price: medicine.cost_price,
      wholesaler_price: medicine.wholesaler_price,
      reseller_price: medicine.reseller_price,
      selling_price: medicine.selling_price,
      quantity_received: quantity,
      quantity_remaining: quantity,
      notes,
    },
  })
}

/** What an undo puts back, in the same { old, new } shape the audit page shows, e.g. selling price 22 -> 20. */
function describeUndo(changes: AuditChanges) {
  if (changes.deleted_medicine) return { status: { old: 'deleted', new: 'restored' } }
  const reversed: Record<string, { old: unknown; new: unknown }> = {}
  for (const [key, value] of Object.entries(changes as Record<string, unknown>)) {
    if (value && typeof value === 'object' && 'old' in value && 'new' in value) {
      const change = value as { old: unknown; new: unknown }
      reversed[key] = { old: change.new, new: change.old }
    }
  }
  return reversed
}

async function rollbackMedicineEdit(tx: any, log: { medicine_id: number | null; changes: string }) {
  const changes = parseChanges(log.changes)
  if (!log.medicine_id) {
    throw new Error('Medicine rollback requires a medicine reference')
  }

  const medicine = await tx.medicine.findUnique({ where: { id: log.medicine_id } })

  if (!medicine) {
    throw new Error('Medicine not found for rollback')
  }

  const updateData: Record<string, unknown> = {}

  if (changes.medicine_name) updateData.medicine_name = changes.medicine_name.old
  if (changes.generic_names) {
    const genericNames = Array.isArray(changes.generic_names.old) ? (changes.generic_names.old as string[]) : []
    updateData.generic_name = genericNames.length > 0 ? genericNames[0] : null
    updateData.generic_names = genericNames.length > 0 ? JSON.stringify(genericNames) : null
  }
  if (changes.dosage_form) updateData.dosage_form = changes.dosage_form.old
  if (changes.strength) updateData.strength = changes.strength.old
  if (changes.category) updateData.category = changes.category.old
  if (changes.classification) updateData.classification = changes.classification.old
  if (changes.product_type) updateData.product_type = changes.product_type.old
  if (changes.cost_price) updateData.cost_price = Number(changes.cost_price.old)
  if (changes.wholesaler_price) updateData.wholesaler_price = Number(changes.wholesaler_price.old)
  if (changes.reseller_price) updateData.reseller_price = Number(changes.reseller_price.old)
  if (changes.selling_price) updateData.selling_price = Number(changes.selling_price.old)
  if (changes.quantity_in_stock) updateData.quantity_in_stock = Number(changes.quantity_in_stock.old)
  if (changes.expiry_date) updateData.expiry_date = asDateOrFallback(changes.expiry_date.old)
  if (changes.reorder_level) updateData.reorder_level = Number(changes.reorder_level.old)
  if (changes.requires_prescription) updateData.requires_prescription = Boolean(changes.requires_prescription.old)
  if (changes.supplier_id) {
    updateData.supplier_id = changes.supplier_id.old === null ? null : Number(changes.supplier_id.old)
  }

  const activeBatches = await tx.batch.findMany({
    where: { medicine_id: log.medicine_id, is_active: true },
    orderBy: { id: 'asc' },
  })
  const rollbackStock = changes.quantity_in_stock
    ? Number(changes.quantity_in_stock.old)
    : null
  const activeBatchTotal = activeBatches.reduce(
    (sum: number, batch: { quantity_remaining: number }) => sum + batch.quantity_remaining,
    0
  )

  if (rollbackStock !== null && activeBatches.length > 1 && rollbackStock !== activeBatchTotal) {
    throw new Error(
      'This product now has multiple active batches, so its stock change cannot be undone here. Use Stock Adjustment to correct the right batch.'
    )
  }

  await tx.medicine.update({
    where: { id: log.medicine_id },
    data: updateData,
  })

  if (activeBatches.length === 1) {
    await tx.batch.update({
      where: { id: activeBatches[0].id },
      data: {
        expiry_date: changes.expiry_date ? asDateOrFallback(changes.expiry_date.old) : activeBatches[0].expiry_date,
        cost_price: changes.cost_price ? Number(changes.cost_price.old) : activeBatches[0].cost_price,
        wholesaler_price: changes.wholesaler_price ? Number(changes.wholesaler_price.old) : activeBatches[0].wholesaler_price,
        reseller_price: changes.reseller_price ? Number(changes.reseller_price.old) : activeBatches[0].reseller_price,
        selling_price: changes.selling_price ? Number(changes.selling_price.old) : activeBatches[0].selling_price,
        supplier_id: changes.supplier_id ? (changes.supplier_id.old === null ? null : Number(changes.supplier_id.old)) : activeBatches[0].supplier_id,
        ...(rollbackStock !== null
          ? {
              quantity_received: Math.max(activeBatches[0].quantity_received, rollbackStock),
              quantity_remaining: rollbackStock,
            }
          : {}),
      },
    })
  } else if (activeBatches.length === 0 && rollbackStock !== null && rollbackStock > 0) {
    await createAutoBatch(tx, log.medicine_id, rollbackStock, 'Auto-created from audit log undo')
  }
}

async function rollbackBatchEdit(tx: any, log: { medicine_id: number | null; medicine_name: string; changes: string }) {
  if (!log.medicine_id) {
    throw new Error('Batch rollback requires a medicine reference')
  }

  const changes = parseChanges(log.changes)
  const batchSearch: Record<string, unknown> = { medicine_id: log.medicine_id }

  if (changes.batch_id !== undefined) {
    batchSearch.id = Number(changes.batch_id)
  } else if (changes.batch_number?.new !== undefined) {
    batchSearch.batch_number = String(changes.batch_number.new)
  } else if (changes.expiry_date?.new !== undefined) {
    batchSearch.expiry_date = asDateOrFallback(changes.expiry_date.new)
  } else if (changes.notes?.new !== undefined) {
    batchSearch.notes = changes.notes.new === null ? null : String(changes.notes.new)
  }

  const batch = await tx.batch.findFirst({
    where: batchSearch,
    orderBy: { updated_at: 'desc' },
  })

  if (!batch) {
    throw new Error('Batch not found for rollback')
  }

  await tx.batch.update({
    where: { id: batch.id },
    data: {
      batch_number: changes.batch_number ? String(changes.batch_number.old) : batch.batch_number,
      expiry_date: changes.expiry_date ? asDateOrFallback(changes.expiry_date.old) : batch.expiry_date,
      supplier_id: changes.supplier_id ? (changes.supplier_id.old === null ? null : Number(changes.supplier_id.old)) : batch.supplier_id,
      cost_price: changes.cost_price ? Number(changes.cost_price.old) : batch.cost_price,
      wholesaler_price: changes.wholesaler_price ? Number(changes.wholesaler_price.old) : batch.wholesaler_price,
      reseller_price: changes.reseller_price ? Number(changes.reseller_price.old) : batch.reseller_price,
      selling_price: changes.selling_price ? Number(changes.selling_price.old) : batch.selling_price,
      quantity_received: changes.quantity_received ? Number(changes.quantity_received.old) : batch.quantity_received,
      quantity_remaining: changes.quantity_remaining ? Number(changes.quantity_remaining.old) : batch.quantity_remaining,
      notes: changes.notes ? (changes.notes.old === null ? null : String(changes.notes.old)) : batch.notes,
    },
  })

  await syncMedicineFromBatches(tx, log.medicine_id)
}

async function restoreDeletedMedicine(tx: any, log: { medicine_id: number | null; changes: string }) {
  const changes = parseChanges(log.changes)
  const deleted = changes.deleted_medicine

  if (!deleted) {
    throw new Error('Deleted medicine payload not found')
  }

  const medicineData = {
    medicine_name: deleted.name,
    generic_name: deleted.generic_name,
    generic_names: deleted.generic_names ? JSON.stringify(deleted.generic_names) : null,
    dosage_form: deleted.dosage_form,
    strength: deleted.strength,
    category: deleted.category,
    classification: deleted.classification,
    product_type: deleted.product_type,
    cost_price: deleted.cost_price,
    wholesaler_price: deleted.wholesaler_price,
    reseller_price: deleted.reseller_price,
    selling_price: deleted.selling_price,
    quantity_in_stock: deleted.quantity_in_stock,
    expiry_date: asDateOrFallback(deleted.expiry_date),
    reorder_level: deleted.reorder_level,
    requires_prescription: deleted.requires_prescription,
    supplier_id: deleted.supplier_id,
    is_active: true,
  }

  const existing = log.medicine_id
    ? await tx.medicine.findUnique({ where: { id: log.medicine_id } })
    : null

  if (existing?.is_active) {
    throw new Error('Medicine already exists')
  }

  if (existing) {
    await tx.medicine.update({
      where: { id: existing.id },
      data: medicineData,
    })
  } else {
    await tx.medicine.create({
      data: {
        id: log.medicine_id ?? undefined,
        ...medicineData,
      },
    })
  }

  const activeBatchIds = Array.isArray(deleted.active_batch_ids)
    ? deleted.active_batch_ids.filter((id: unknown) => Number.isInteger(id))
    : []

  if (activeBatchIds.length > 0 && log.medicine_id) {
    await tx.batch.updateMany({
      where: {
        id: { in: activeBatchIds },
        medicine_id: log.medicine_id,
      },
      data: { is_active: true },
    })
  }

  // Older delete logs did not record batch ids, which would leave stock with no sellable batch.
  if (log.medicine_id && deleted.quantity_in_stock > 0) {
    const activeCount = await tx.batch.count({ where: { medicine_id: log.medicine_id, is_active: true } })
    if (activeCount === 0) {
      await createAutoBatch(tx, log.medicine_id, deleted.quantity_in_stock, 'Auto-created when restoring deleted product')
    }
  }
}

/**
 * Undo a product/batch edit or a product delete. Audit entries are never deleted:
 * the original entry stays and a new UNDO entry records who undid it.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const access = await requireManager(request)
    if (access.response) return access.response

    const logId = parseInt(params.id)
    if (!Number.isInteger(logId)) {
      return NextResponse.json({ error: 'Invalid log id' }, { status: 400 })
    }

    const log = await prisma.medicineAuditLog.findUnique({ where: { id: logId } })
    if (!log) {
      return NextResponse.json({ error: 'Audit log not found' }, { status: 404 })
    }

    const changes = parseChanges(log.changes)
    // Only product changes can be rolled back; sale edits, voids, shift closes and exports are history only.
    const undoable = log.medicine_id !== null && (
      (log.action === 'DELETE' && Boolean(changes.deleted_medicine)) || log.action === 'EDIT'
    )
    if (!undoable) {
      return NextResponse.json({ error: 'This entry cannot be undone.' }, { status: 400 })
    }

    const alreadyUndone = await prisma.medicineAuditLog.findFirst({
      where: { action: 'UNDO', changes: { contains: `"undone_log_id":${logId},` } },
      select: { id: true },
    })
    if (alreadyUndone) {
      return NextResponse.json({ error: 'This change was already undone.' }, { status: 400 })
    }

    // Restoring a deleted product that was added again since would leave two copies.
    if (changes.deleted_medicine) {
      const deleted = changes.deleted_medicine
      const duplicate = await findDuplicateProduct(
        { medicine_name: deleted.name, strength: deleted.strength, dosage_form: deleted.dosage_form },
        log.medicine_id,
      )
      if (duplicate) {
        return NextResponse.json(
          { error: `${duplicate.medicine_name} ${duplicate.strength} is already in the product list, so restoring it would make a duplicate.` },
          { status: 400 },
        )
      }
    }

    await prisma.$transaction(async (tx) => {
      const hasBatchSpecificChanges = Boolean(
        changes.batch_id ||
        changes.batch_number ||
        changes.expiry_date ||
        changes.notes
      )

      if (changes.deleted_medicine) {
        await restoreDeletedMedicine(tx, log)
      } else if (hasBatchSpecificChanges) {
        await rollbackBatchEdit(tx, log)
      } else {
        await rollbackMedicineEdit(tx, log)
      }

      await tx.medicineAuditLog.create({
        data: {
          medicine_id: log.medicine_id,
          medicine_name: log.medicine_name,
          action: 'UNDO',
          user_type: getAuditActorLabel(request),
          // undone_log_id must stay first: repeat-undo detection looks for it at the start.
          changes: JSON.stringify({ undone_log_id: logId, undone_action: log.action, ...describeUndo(changes) }),
        },
      })
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error undoing audit log:', error)
    const message = error instanceof Error ? error.message : 'Failed to undo change'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

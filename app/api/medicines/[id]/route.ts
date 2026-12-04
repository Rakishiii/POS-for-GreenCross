import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { parseIntegerInRange } from '@/lib/validation'
import { getAuditActorLabel } from '@/lib/audit'
import { requireMinimumRole } from '@/lib/server-auth'
import { normalizeProductDetails } from '@/lib/product-types'

export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const access = await requireMinimumRole(request, 'Pharmacist')
    if (access.response) return access.response

    const data = await request.json()
    const productDetails = normalizeProductDetails(data)
    if ('error' in productDetails) {
      return NextResponse.json({ error: productDetails.error }, { status: 400 })
    }

    const id = parseInt(params.id)
    const actorLabel = getAuditActorLabel(request)

    // Get old data first
    const oldMedicine = await prisma.medicine.findUnique({ where: { id } })
    if (!oldMedicine) {
      return NextResponse.json({ error: 'Medicine not found' }, { status: 404 })
    }

    // Validate required fields
    if (!data.medicine_name) {
      return NextResponse.json({ error: 'Product name is required' }, { status: 400 })
    }
    if (!data.selling_price) {
      return NextResponse.json({ error: 'Selling price is required' }, { status: 400 })
    }
    if (data.quantity_in_stock === undefined || data.quantity_in_stock === null) {
      return NextResponse.json({ error: 'Quantity is required' }, { status: 400 })
    }
    if (data.reorder_level === undefined || data.reorder_level === null) {
      return NextResponse.json({ error: 'Reorder level is required' }, { status: 400 })
    }
    // expiry_date may be null for "no expiry" items

    const stockQuantity = parseIntegerInRange(data.quantity_in_stock, 'Quantity in stock')
    if ('error' in stockQuantity) {
      return NextResponse.json({ error: stockQuantity.error }, { status: 400 })
    }

    const reorderLevel = parseIntegerInRange(data.reorder_level, 'Reorder level')
    if ('error' in reorderLevel) {
      return NextResponse.json({ error: reorderLevel.error }, { status: 400 })
    }

    const activeBatches = await prisma.batch.findMany({
      where: {
        medicine_id: id,
        is_active: true,
      },
      select: {
        id: true,
        quantity_received: true,
        quantity_remaining: true,
      },
      orderBy: { id: 'asc' },
    })
    const activeBatchTotal = activeBatches.reduce(
      (sum, batch) => sum + batch.quantity_remaining,
      0
    )

    if (activeBatches.length > 1 && stockQuantity.value !== activeBatchTotal) {
      return NextResponse.json(
        {
          error:
            'This product has multiple active batches. Please use Add Batch or Stock Adjustment so the correct batch quantity is updated.',
        },
        { status: 400 }
      )
    }

    const nextExpiryDate = data.expiry_date ? new Date(data.expiry_date) : new Date('9999-12-31')

    const medicine = await prisma.$transaction(async (tx) => {
      // Look up or create supplier by name if provided
      let supplierId: number | null = null
      if (data.supplier_name && data.supplier_name.trim()) {
        const supplierName = data.supplier_name.trim()
        const existingSupplier = await tx.supplier.findFirst({
          where: {
            supplier_name: supplierName,
            is_active: true,
          },
        })

        const supplier = existingSupplier ?? await tx.supplier.create({
          data: {
            supplier_name: supplierName,
          },
        })

        supplierId = supplier.id
      }

      // Update medicine
      const updatedMedicine = await tx.medicine.update({
        where: { id },
        data: {
          medicine_name: data.medicine_name,
          generic_name: (Array.isArray(data.generic_names) ? (data.generic_names[0] || null) : (data.generic_name || null)),
          generic_names: Array.isArray(data.generic_names)
            ? JSON.stringify(data.generic_names)
            : (data.generic_name ? JSON.stringify([data.generic_name]) : null),
          dosage_form: productDetails.value.dosage_form,
          strength: productDetails.value.strength,
          category: productDetails.value.category,
          classification: productDetails.value.classification,
          product_type: productDetails.value.product_type,
          cost_price: data.cost_price || 0,
          wholesaler_price: data.wholesaler_price || 0,
          reseller_price: data.reseller_price || 0,
          selling_price: data.selling_price,
          quantity_in_stock: stockQuantity.value,
          expiry_date: nextExpiryDate,
          reorder_level: reorderLevel.value,
          requires_prescription: productDetails.value.requires_prescription,
          supplier_id: supplierId,
        },
      })

      if (activeBatches.length === 1) {
        const activeBatch = activeBatches[0]
        await tx.batch.update({
          where: { id: activeBatch.id },
          data: {
            expiry_date: updatedMedicine.expiry_date,
            cost_price: data.cost_price ?? updatedMedicine.cost_price,
            wholesaler_price: data.wholesaler_price ?? updatedMedicine.wholesaler_price,
            reseller_price: data.reseller_price ?? updatedMedicine.reseller_price,
            selling_price: data.selling_price ?? updatedMedicine.selling_price,
            supplier_id: updatedMedicine.supplier_id,
            quantity_received: Math.max(activeBatch.quantity_received, stockQuantity.value),
            quantity_remaining: stockQuantity.value,
          },
        })
      } else if (activeBatches.length === 0 && stockQuantity.value > 0) {
        await tx.batch.create({
          data: {
            medicine_id: id,
            batch_number: `AUTO-${id}`,
            expiry_date: updatedMedicine.expiry_date,
            supplier_id: updatedMedicine.supplier_id,
            cost_price: data.cost_price || 0,
            wholesaler_price: data.wholesaler_price || 0,
            reseller_price: data.reseller_price || 0,
            selling_price: data.selling_price,
            quantity_received: stockQuantity.value,
            quantity_remaining: stockQuantity.value,
            notes: 'Auto-created from product edit',
          },
        })
      }

      if (oldMedicine.supplier_id !== supplierId) {
        await tx.batch.updateMany({
          where: {
            medicine_id: id,
            is_active: true,
            OR: [
              { supplier_id: null },
              ...(oldMedicine.supplier_id ? [{ supplier_id: oldMedicine.supplier_id }] : []),
            ],
          },
          data: {
            supplier_id: supplierId,
          },
        })
      }

      // Log the changes
      const changes: any = {}
      if (oldMedicine.medicine_name !== data.medicine_name) changes.medicine_name = { old: oldMedicine.medicine_name, new: data.medicine_name }
      // compare generic names arrays or single value
      const oldGens = oldMedicine.generic_names ? JSON.parse(oldMedicine.generic_names as string) : (oldMedicine.generic_name ? [oldMedicine.generic_name] : [])
      const newGens = Array.isArray(data.generic_names) ? data.generic_names : (data.generic_name ? [data.generic_name] : [])
      if (JSON.stringify(oldGens) !== JSON.stringify(newGens)) changes.generic_names = { old: oldGens, new: newGens }
      if (oldMedicine.dosage_form !== updatedMedicine.dosage_form) changes.dosage_form = { old: oldMedicine.dosage_form, new: updatedMedicine.dosage_form }
      if (oldMedicine.strength !== updatedMedicine.strength) changes.strength = { old: oldMedicine.strength, new: updatedMedicine.strength }
      if (oldMedicine.category !== updatedMedicine.category) changes.category = { old: oldMedicine.category, new: updatedMedicine.category }
      if (oldMedicine.classification !== updatedMedicine.classification) changes.classification = { old: oldMedicine.classification, new: updatedMedicine.classification }
      if (oldMedicine.product_type !== updatedMedicine.product_type) changes.product_type = { old: oldMedicine.product_type, new: updatedMedicine.product_type }
      if (oldMedicine.cost_price !== data.cost_price) changes.cost_price = { old: oldMedicine.cost_price, new: data.cost_price }
      if (oldMedicine.wholesaler_price !== data.wholesaler_price) changes.wholesaler_price = { old: oldMedicine.wholesaler_price, new: data.wholesaler_price }
      if (oldMedicine.reseller_price !== data.reseller_price) changes.reseller_price = { old: oldMedicine.reseller_price, new: data.reseller_price }
      if (oldMedicine.selling_price !== data.selling_price) changes.selling_price = { old: oldMedicine.selling_price, new: data.selling_price }
      if (oldMedicine.quantity_in_stock !== stockQuantity.value) changes.quantity_in_stock = { old: oldMedicine.quantity_in_stock, new: stockQuantity.value }
      if (oldMedicine.reorder_level !== reorderLevel.value) changes.reorder_level = { old: oldMedicine.reorder_level, new: reorderLevel.value }
      if (oldMedicine.requires_prescription !== updatedMedicine.requires_prescription) changes.requires_prescription = { old: oldMedicine.requires_prescription, new: updatedMedicine.requires_prescription }
      if (oldMedicine.supplier_id !== supplierId) changes.supplier_id = { old: oldMedicine.supplier_id, new: supplierId }

      if (Object.keys(changes).length > 0) {
        await tx.medicineAuditLog.create({
          data: {
            medicine_id: id,
            medicine_name: updatedMedicine.medicine_name,
            action: 'EDIT',
            user_type: actorLabel,
            changes: JSON.stringify(changes)
          }
        })
      }

      return updatedMedicine
    })

    return NextResponse.json(medicine)
  } catch (error) {
    console.error('Error updating medicine:', error)
    const message = error instanceof Error ? error.message : 'Failed to update product'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const access = await requireMinimumRole(request, 'Pharmacist')
    if (access.response) return access.response

    const id = Number(params.id)
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: 'Invalid medicine id' }, { status: 400 })
    }

    const actorLabel = getAuditActorLabel(request)

    const medicine = await prisma.medicine.findFirst({
      where: { id, is_active: true },
    })
    if (!medicine) {
      return NextResponse.json({ error: 'Medicine not found' }, { status: 404 })
    }

    await prisma.$transaction(async (tx) => {
      const activeBatches = await tx.batch.findMany({
        where: { medicine_id: id, is_active: true },
        select: { id: true },
      })

      await tx.medicineAuditLog.create({
        data: {
          medicine_id: id,
          medicine_name: medicine.medicine_name,
          action: 'DELETE',
          user_type: actorLabel,
          changes: JSON.stringify({
            deleted_medicine: {
              name: medicine.medicine_name,
              generic_name: medicine.generic_name,
              generic_names: medicine.generic_names ? JSON.parse(medicine.generic_names as string) : null,
              dosage_form: medicine.dosage_form,
              strength: medicine.strength,
              category: medicine.category,
              classification: medicine.classification,
              product_type: medicine.product_type,
              cost_price: medicine.cost_price,
              wholesaler_price: medicine.wholesaler_price,
              reseller_price: medicine.reseller_price,
              selling_price: medicine.selling_price,
              quantity_in_stock: medicine.quantity_in_stock,
              expiry_date: medicine.expiry_date,
              reorder_level: medicine.reorder_level,
              requires_prescription: medicine.requires_prescription,
              supplier_id: medicine.supplier_id,
              active_batch_ids: activeBatches.map((batch) => batch.id),
            },
          }),
        },
      })

      await tx.batch.updateMany({
        where: { medicine_id: id, is_active: true },
        data: { is_active: false },
      })

      await tx.medicine.update({
        where: { id },
        data: { is_active: false },
      })
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting medicine:', error)
    return NextResponse.json({ error: 'Failed to delete medicine' }, { status: 500 })
  }
}

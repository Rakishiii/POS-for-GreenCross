import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { MAX_STOCK_QUANTITY, parseIntegerInRange } from '@/lib/validation'
import { isPastDate } from '@/lib/price-warnings'
import { requireMinimumRole } from '@/lib/server-auth'

export async function GET() {
  try {
    const batches = await prisma.batch.findMany({
      where: { is_active: true },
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
        supplier: { select: { supplier_name: true } },
      },
      orderBy: { expiry_date: 'asc' },
    })

    return NextResponse.json(batches)
  } catch (error) {
    console.error('Error fetching batches:', error)
    return NextResponse.json({ error: 'Failed to fetch batches' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const access = await requireMinimumRole(request, 'Pharmacist')
    if (access.response) return access.response

    const data = await request.json()
    const quantityReceived = parseIntegerInRange(data.quantity_received, 'Quantity received', { min: 1 })
    if ('error' in quantityReceived) {
      return NextResponse.json({ error: quantityReceived.error }, { status: 400 })
    }

    // Expired stock can't be sold, so receiving it is always a typing mistake.
    if (typeof data.expiry_date !== 'string' || Number.isNaN(new Date(data.expiry_date).getTime())) {
      return NextResponse.json({ error: 'Enter a valid expiry date.' }, { status: 400 })
    }
    if (isPastDate(data.expiry_date.slice(0, 10))) {
      return NextResponse.json({ error: 'The expiry date is in the past. Expired stock cannot be added.' }, { status: 400 })
    }
    // A ₱0 batch price would silently fall back to the product price at the POS.
    if (!(Number(data.selling_price) > 0)) {
      return NextResponse.json({ error: 'Selling price must be above ₱0.' }, { status: 400 })
    }
    const batchNumber = typeof data.batch_number === 'string' ? data.batch_number.trim() : ''
    if (!batchNumber) return NextResponse.json({ error: 'Enter the batch number.' }, { status: 400 })
    const sameBatch = await prisma.batch.findFirst({
      where: { medicine_id: Number(data.medicine_id), batch_number: batchNumber, is_active: true, quantity_remaining: { gt: 0 } },
      select: { id: true },
    })
    if (sameBatch) {
      return NextResponse.json({ error: `Batch #${batchNumber} is already in stock for this product. Check the batch number, or use Stock adjustment to add units to it.` }, { status: 409 })
    }

    let supplierId = null
    if (data.supplier_name && data.supplier_name.trim()) {
      const supplierName = data.supplier_name.trim()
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

      supplierId = supplier.id
    }
    
    if (data.supplier_id) {
      const selectedSupplierId = Number(data.supplier_id)
      if (Number.isInteger(selectedSupplierId)) {
        const activeSupplier = await prisma.supplier.findFirst({
          where: {
            id: selectedSupplierId,
            is_active: true,
          },
          select: { id: true },
        })

        supplierId = activeSupplier?.id ?? supplierId
      }
    }

    const existingQuantity = await prisma.batch.aggregate({
      where: { medicine_id: data.medicine_id, is_active: true },
      _sum: { quantity_remaining: true },
    })
    const nextQuantity = (existingQuantity._sum.quantity_remaining || 0) + quantityReceived.value

    if (nextQuantity > MAX_STOCK_QUANTITY) {
      return NextResponse.json(
        {
          error: `Total stock would become ${nextQuantity.toLocaleString()}, above the ${MAX_STOCK_QUANTITY.toLocaleString()} limit.`,
        },
        { status: 400 }
      )
    }

    const batch = await prisma.batch.create({
      data: {
        medicine_id: data.medicine_id,
        batch_number: batchNumber,
        expiry_date: new Date(data.expiry_date),
        supplier_id: supplierId || null,
        cost_price: data.cost_price ?? 0,
        wholesaler_price: data.wholesaler_price ?? 0,
        reseller_price: data.reseller_price ?? 0,
        selling_price: data.selling_price ?? 0,
        quantity_received: quantityReceived.value,
        quantity_remaining: quantityReceived.value,
        notes: data.notes || null,
      },
    })

    // Update medicine's total quantity and latest expiry
    const totalQuantity = await prisma.batch.aggregate({
      where: { medicine_id: data.medicine_id, is_active: true },
      _sum: { quantity_remaining: true },
    })

    const nearestBatch = await prisma.batch.findFirst({
      where: { medicine_id: data.medicine_id, is_active: true },
      orderBy: { expiry_date: 'asc' },
    })

    await prisma.medicine.update({
      where: { id: data.medicine_id },
      data: {
        quantity_in_stock: totalQuantity._sum.quantity_remaining || 0,
        expiry_date: nearestBatch?.expiry_date || new Date(),
        cost_price: data.cost_price ?? 0,
        wholesaler_price: data.wholesaler_price ?? 0,
        reseller_price: data.reseller_price ?? 0,
        selling_price: data.selling_price ?? 0,
      },
    })

    return NextResponse.json(batch)
  } catch (error) {
    console.error('Error creating batch:', error)
    return NextResponse.json({ error: 'Failed to create batch' }, { status: 500 })
  }
}

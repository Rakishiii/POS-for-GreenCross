import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { parseIntegerInRange } from '@/lib/validation'
import { requireMinimumRole } from '@/lib/server-auth'

export async function GET() {
  try {
    const medicines = await prisma.medicine.findMany({
      where: { is_active: true },
      include: {
        supplier: {
          select: { supplier_name: true },
        },
        batches: {
          where: { is_active: true },
          orderBy: { expiry_date: 'asc' },
          select: {
            id: true,
            medicine_id: true,
            batch_number: true,
            expiry_date: true,
            supplier_id: true,
            cost_price: true,
            wholesaler_price: true,
            reseller_price: true,
            selling_price: true,
            quantity_received: true,
            quantity_remaining: true,
            date_received: true,
            notes: true,
            is_active: true,
            created_at: true,
            updated_at: true,
            supplier: {
              select: { supplier_name: true },
            },
          },
        },
      },
      orderBy: { medicine_name: 'asc' },
    })

    // parse stored JSON strings for generic_names (if present)
    const parsed = medicines.map(m => ({
      ...m,
      generic_names: m.generic_names ? JSON.parse(m.generic_names as string) : null,
    }))

    return NextResponse.json(parsed)
  } catch (error) {
    console.error('Error fetching medicines:', error)
    return NextResponse.json({ error: 'Failed to fetch medicines' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const access = requireMinimumRole(request, 'Pharmacist')
    if (access.response) return access.response

    const data = await request.json()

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

    const medicine = await prisma.$transaction(async (tx) => {
      let supplierId = null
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

      const createdMedicine = await tx.medicine.create({
        data: {
          medicine_name: data.medicine_name,
          generic_name: (Array.isArray(data.generic_names) ? (data.generic_names[0] || null) : (data.generic_name || null)),
          generic_names: Array.isArray(data.generic_names)
            ? JSON.stringify(data.generic_names)
            : (data.generic_name ? JSON.stringify([data.generic_name]) : null),
          dosage_form: data.dosage_form || 'N/A',
          strength: data.strength || 'N/A',
          category: data.category || 'Other',
          classification: data.classification || 'N/A',
          product_type: data.product_type || 'Medicine',
          cost_price: data.cost_price || 0,
          wholesaler_price: data.wholesaler_price || 0,
          reseller_price: data.reseller_price || 0,
          selling_price: data.selling_price,
          quantity_in_stock: stockQuantity.value,
          expiry_date: data.expiry_date ? new Date(data.expiry_date) : new Date('9999-12-31'),
          reorder_level: reorderLevel.value,
          requires_prescription: data.requires_prescription || false,
          supplier_id: supplierId,
        },
      })

      await tx.batch.create({
        data: {
          medicine_id: createdMedicine.id,
          batch_number: `AUTO-${createdMedicine.id}`,
          expiry_date: data.expiry_date ? new Date(data.expiry_date) : new Date('9999-12-31'),
          supplier_id: supplierId,
          cost_price: data.cost_price || 0,
          wholesaler_price: data.wholesaler_price || 0,
          reseller_price: data.reseller_price || 0,
          selling_price: data.selling_price,
          quantity_received: stockQuantity.value,
          quantity_remaining: stockQuantity.value,
          notes: 'Auto-created from medicine entry',
        },
      })

      return createdMedicine
    })

    return NextResponse.json(medicine)
  } catch (error) {
    console.error('Error creating medicine:', error)
    const message = error instanceof Error ? error.message : 'Failed to create product'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { parseIntegerInRange } from '@/lib/validation'
import { requireMinimumRole } from '@/lib/server-auth'
import { Prisma } from '@prisma/client'
import { buildPaginationMeta, parsePagination } from '@/lib/pagination'
import { normalizeProductDetails } from '@/lib/product-types'
import { parseGenericNames } from '@/lib/format'
import { buildMedicineWhere } from '@/lib/medicine-query'

function withGenericNames<T extends { generic_names: string | null }>(medicine: T) {
  const names = parseGenericNames(medicine.generic_names)
  return { ...medicine, generic_names: names.length > 0 ? names : null }
}

const medicineInclude = {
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
} satisfies Prisma.MedicineInclude

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const paginated = searchParams.has('page') || searchParams.has('limit')
    const where = buildMedicineWhere(searchParams)

    if (paginated) {
      const { page, limit } = parsePagination(searchParams)
      const [total, categoryRows] = await Promise.all([
        prisma.medicine.count({ where }),
        prisma.medicine.findMany({
          where: { is_active: true },
          distinct: ['category'],
          select: { category: true },
          orderBy: { category: 'asc' },
        }),
      ])
      const pagination = buildPaginationMeta(total, page, limit)
      const medicines = await prisma.medicine.findMany({
        where,
        include: medicineInclude,
        orderBy: { medicine_name: 'asc' },
        skip: (pagination.page - 1) * limit,
        take: limit,
      })

      return NextResponse.json({
        items: medicines.map(withGenericNames),
        pagination,
        categories: categoryRows.map((entry) => entry.category),
      })
    }

    // Stock Adjustment also lists recently emptied (archived) batches so a mistaken zero can be corrected.
    // shortcut: a deleted empty batch looks the same as a sold-out one; the 30-day window limits both
    // that and list growth. Add a "deleted" flag on Batch if deleted batches must never come back.
    const emptiedSince = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    const include = searchParams.get('includeEmptyBatches') === '1'
      ? {
          ...medicineInclude,
          batches: {
            ...medicineInclude.batches,
            where: { OR: [{ is_active: true }, { quantity_remaining: 0, updated_at: { gte: emptiedSince } }] },
          },
        }
      : medicineInclude
    const medicines = await prisma.medicine.findMany({
      where: { is_active: true },
      include,
      orderBy: { medicine_name: 'asc' },
    })

    return NextResponse.json(medicines.map(withGenericNames))
  } catch (error) {
    console.error('Error fetching medicines:', error)
    return NextResponse.json({ error: 'Failed to fetch medicines' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const access = await requireMinimumRole(request, 'Pharmacist')
    if (access.response) return access.response

    const data = await request.json()
    const productDetails = normalizeProductDetails(data)
    if ('error' in productDetails) {
      return NextResponse.json({ error: productDetails.error }, { status: 400 })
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

    // Warn before creating a second copy of an existing product; the user can confirm to add it anyway.
    if (!data.confirm_duplicate) {
      const normalize = (value: unknown) => String(value ?? '').toLowerCase().replace(/\s+/g, '')
      // SQLite LIKE (Prisma contains) is case-insensitive, so this narrows the rows before the exact compare.
      const candidates = await prisma.medicine.findMany({
        where: { is_active: true, medicine_name: { contains: String(data.medicine_name).trim() } },
        select: { id: true, medicine_name: true, strength: true, dosage_form: true, quantity_in_stock: true },
      })
      const duplicate = candidates.find((candidate) =>
        normalize(candidate.medicine_name) === normalize(data.medicine_name) &&
        normalize(candidate.strength) === normalize(productDetails.value.strength) &&
        normalize(candidate.dosage_form) === normalize(productDetails.value.dosage_form)
      )
      if (duplicate) {
        return NextResponse.json({ error: 'This product already exists', duplicate }, { status: 409 })
      }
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
          expiry_date: data.expiry_date ? new Date(data.expiry_date) : new Date('9999-12-31'),
          reorder_level: reorderLevel.value,
          requires_prescription: productDetails.value.requires_prescription,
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

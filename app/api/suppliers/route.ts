import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server-auth'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET() {
  try {
    const suppliers = await prisma.supplier.findMany({
      where: { is_active: true },
      orderBy: { supplier_name: 'asc' },
    })

    return NextResponse.json(suppliers)
  } catch (error) {
    console.error('Error fetching suppliers:', error)
    return NextResponse.json({ error: 'Failed to fetch suppliers' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const access = await requireAdmin(request)
    if (access.response) return access.response

    const data = await request.json()
    const supplierName = String(data.supplier_name ?? '').trim()

    if (!supplierName) {
      return NextResponse.json({ error: 'Supplier name is required' }, { status: 400 })
    }

    const existingSupplier = await prisma.supplier.findFirst({
      where: { supplier_name: supplierName },
    })

    const supplier = existingSupplier
      ? await prisma.supplier.update({
          where: { id: existingSupplier.id },
          data: {
            supplier_name: supplierName,
            contact_number: data.contact_number || null,
            email: data.email || null,
            address: data.address || null,
            notes: data.notes || null,
            is_active: true,
          },
        })
      : await prisma.supplier.create({
          data: {
            supplier_name: supplierName,
            contact_number: data.contact_number || null,
            email: data.email || null,
            address: data.address || null,
            notes: data.notes || null,
          },
        })

    return NextResponse.json(supplier)
  } catch (error) {
    console.error('Error saving supplier:', error)
    return NextResponse.json({ error: 'Failed to save supplier' }, { status: 500 })
  }
}

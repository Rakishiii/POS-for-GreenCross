import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'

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
    const data = await request.json()

    const supplier = await prisma.supplier.create({
      data: {
        supplier_name: data.supplier_name,
        contact_number: data.contact_number || null,
        email: data.email || null,
        address: data.address || null,
        notes: data.notes || null,
      },
    })

    return NextResponse.json(supplier)
  } catch (error) {
    return NextResponse.json({ error: 'Failed to create supplier' }, { status: 500 })
  }
}

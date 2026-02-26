import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'

export async function GET() {
  try {
    const medicines = await prisma.medicine.findMany({
      orderBy: { medicine_name: 'asc' },
    })

    return NextResponse.json(medicines)
  } catch (error) {
    console.error('Error fetching medicines:', error)
    return NextResponse.json({ error: 'Failed to fetch medicines' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const data = await request.json()

    const medicine = await prisma.medicine.create({
      data: {
        medicine_name: data.medicine_name,
        generic_name: data.generic_name,
        dosage_form: data.dosage_form,
        strength: data.strength,
        selling_price: data.selling_price,
        quantity_in_stock: data.quantity_in_stock,
        expiry_date: new Date(data.expiry_date),
        reorder_level: data.reorder_level,
        requires_prescription: data.requires_prescription,
      },
    })

    return NextResponse.json(medicine)
  } catch (error) {
    return NextResponse.json({ error: 'Failed to create medicine' }, { status: 500 })
  }
}

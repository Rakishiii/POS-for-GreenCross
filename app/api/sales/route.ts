import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'

export async function GET() {
  try {
    const sales = await prisma.sale.findMany({
      include: {
        items: {
          include: {
            medicine: true
          }
        }
      },
      orderBy: {
        sale_date: 'desc'
      }
    })

    const formatted = sales.map(sale => ({
      id: sale.id,
      totalAmount: sale.total_amount,
      discountAmount: sale.discount_amount,
      finalAmount: sale.final_amount,
      paymentMethod: sale.payment_method,
      pharmacistName: sale.pharmacist_name,
      createdAt: sale.sale_date,
      items: sale.items.map(item => ({
        id: item.id,
        medicineName: item.medicine.medicine_name,
        quantity: item.quantity,
        price: item.price
      }))
    }))

    return NextResponse.json(formatted)
  } catch (error) {
    console.error('Error fetching sales:', error)
    return NextResponse.json({ error: 'Failed to fetch sales' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const data = await request.json()

    // Validate stock for all items
    for (const item of data.items) {
      const medicine = await prisma.medicine.findUnique({
        where: { id: item.medicine_id },
      })

      if (!medicine) {
        return NextResponse.json(
          { error: `Medicine with ID ${item.medicine_id} not found` },
          { status: 400 }
        )
      }

      // Check expiry
      if (new Date(medicine.expiry_date) < new Date()) {
        return NextResponse.json(
          { error: `${medicine.medicine_name} has expired` },
          { status: 400 }
        )
      }

      // Check stock
      if (medicine.quantity_in_stock < item.quantity) {
        return NextResponse.json(
          { error: `Insufficient stock for ${medicine.medicine_name}` },
          { status: 400 }
        )
      }
    }

    // Create sale with items in transaction
    const sale = await prisma.$transaction(async (tx) => {
      // Create the sale
      const newSale = await tx.sale.create({
        data: {
          total_amount: data.total_amount,
          discount_amount: data.discount_amount,
          final_amount: data.final_amount,
          payment_method: data.payment_method,
          pharmacist_name: data.pharmacist_name || 'Unknown',
        },
      })

      // Create sale items and update stock
      for (const item of data.items) {
        await tx.saleItem.create({
          data: {
            sale_id: newSale.id,
            medicine_id: item.medicine_id,
            quantity: item.quantity,
            price: item.price,
          },
        })

        // Deduct stock
        await tx.medicine.update({
          where: { id: item.medicine_id },
          data: {
            quantity_in_stock: {
              decrement: item.quantity,
            },
          },
        })
      }

      return newSale
    })

    return NextResponse.json({ success: true, saleId: sale.id })
  } catch (error) {
    console.error('Sale error:', error)
    return NextResponse.json({ error: 'Failed to complete sale' }, { status: 500 })
  }
}

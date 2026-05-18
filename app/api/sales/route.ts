import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'

export async function GET() {
  try {
    const sales = await prisma.sale.findMany({
      include: {
        user: true,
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
      pharmacistName: sale.user?.name || sale.pharmacist_name,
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

    const clientId = typeof data.client_id === 'string' && data.client_id.trim() ? data.client_id.trim() : null

    // If client provided an idempotency key, ignore duplicate submissions
    if (clientId) {
      const existing = await prisma.sale.findUnique({ where: { client_id: clientId } })
      if (existing) {
        return NextResponse.json({ success: true, saleId: existing.id })
      }
    }

    // Create sale with items in a transaction and validate stock inside the transaction
    let sale
    try {
      sale = await prisma.$transaction(async (tx) => {
      const linkedUser = data.user_id
        ? await tx.user.findUnique({ where: { id: Number(data.user_id) } })
        : null

      // Re-check availability for each item within the transaction
      for (const item of data.items) {
        const medicine = await tx.medicine.findUnique({ where: { id: item.medicine_id } })

        if (!medicine) {
          throw new Error(`Medicine with ID ${item.medicine_id} not found`)
        }

        if (new Date(medicine.expiry_date) < new Date()) {
          throw new Error(`${medicine.medicine_name} has expired`)
        }

        if (medicine.quantity_in_stock < item.quantity) {
          throw new Error(`Insufficient stock for ${medicine.medicine_name}`)
        }
      }

      // Create the sale (store client_id when provided)
      const newSale = await tx.sale.create({
        data: {
          total_amount: data.total_amount,
          discount_amount: data.discount_amount,
          final_amount: data.final_amount,
          payment_method: data.payment_method,
          pharmacist_name: linkedUser?.name || data.pharmacist_name || 'Unknown',
          user_id: linkedUser?.id || null,
          client_id: clientId,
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
    } catch (err) {
      // Handle unique constraint race on client_id (idempotency)
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        (err as any).code === 'P2002' &&
        clientId
      ) {
        const existing = await prisma.sale.findUnique({ where: { client_id: clientId } })
        if (existing) {
          return NextResponse.json({ success: true, saleId: existing.id })
        }
      }

      throw err
    }
    return NextResponse.json({ success: true, saleId: sale.id })
  } catch (error) {
    console.error('Sale error:', error)
    return NextResponse.json({ error: (error as Error).message || 'Failed to complete sale' }, { status: 500 })
  }
}

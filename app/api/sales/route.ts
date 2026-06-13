import { prisma } from '@/lib/prisma'
import { isPromotionActive, parsePromotionRule } from '@/lib/promotions'
import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'

type BatchStockRecord = {
  id: number
  quantity_remaining: number
  quantity_received: number
}

type PromoTargetRecord = {
  batch_id: number
  promotion: {
    active: boolean
    start_date: Date | null
    end_date: Date | null
  }
}

async function getActiveBatchesForMedicine(tx: any, medicineId: number) {
  return tx.batch.findMany({
    where: {
      medicine_id: medicineId,
      is_active: true,
      quantity_remaining: { gt: 0 },
    },
    orderBy: [{ expiry_date: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      quantity_remaining: true,
      quantity_received: true,
    },
  }) as Promise<BatchStockRecord[]>
}

async function getPromotedBatchIdsForMedicine(tx: any, medicineId: number) {
  const targets = (await tx.promotionTarget.findMany({
    where: {
      batch: {
        medicine_id: medicineId,
      },
    },
    select: {
      batch_id: true,
      promotion: {
        select: {
          active: true,
          start_date: true,
          end_date: true,
        },
      },
    },
  })) as PromoTargetRecord[]

  return targets
    .filter((target) => isPromotionActive(target.promotion))
    .map((target) => target.batch_id)
}

async function consumeBatchStock(
  tx: any,
  medicineId: number,
  quantity: number,
  excludedBatchIds: number[] = []
) {
  const excludedBatchIdSet = new Set(excludedBatchIds)
  const batches = (await tx.batch.findMany({
    where: {
      medicine_id: medicineId,
      is_active: true,
      quantity_remaining: { gt: 0 },
      ...(excludedBatchIds.length > 0 ? { id: { notIn: excludedBatchIds } } : {}),
    },
    orderBy: [{ expiry_date: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      quantity_remaining: true,
      quantity_received: true,
    },
  })) as BatchStockRecord[]

  let remaining = quantity
  let firstBatchId: number | null = null

  for (const batch of batches) {
    if (remaining <= 0) break

    if (excludedBatchIdSet.has(batch.id)) continue

    const take = Math.min(batch.quantity_remaining, remaining)
    if (take <= 0) continue

    if (firstBatchId === null) {
      firstBatchId = batch.id
    }

    await tx.batch.update({
      where: { id: batch.id },
      data: {
        quantity_remaining: {
          decrement: take,
        },
      },
    })

    remaining -= take
  }

  if (remaining > 0) {
    throw new Error('Insufficient batch stock')
  }

  return firstBatchId
}

async function consumeSpecificBatchStock(tx: any, batchId: number, quantity: number) {
  const batch = (await tx.batch.findUnique({
    where: { id: batchId },
    select: {
      id: true,
      medicine_id: true,
      quantity_remaining: true,
      quantity_received: true,
      is_active: true,
    },
  })) as (BatchStockRecord & { medicine_id: number; is_active: boolean }) | null

  if (!batch) {
    throw new Error('Target batch not found')
  }

  if (!batch.is_active || batch.quantity_remaining < quantity) {
    throw new Error('Insufficient batch stock')
  }

  await tx.batch.update({
    where: { id: batch.id },
    data: {
      quantity_remaining: {
        decrement: quantity,
      },
      ...(batch.quantity_remaining - quantity === 0 ? { is_active: false } : {}),
    },
  })

  return batch.id
}

async function consumeMedicineOnlyStock(tx: any, medicineId: number, quantity: number) {
  const medicine = await tx.medicine.findUnique({
    where: { id: medicineId },
    select: {
      id: true,
      medicine_name: true,
      quantity_in_stock: true,
    },
  })

  if (!medicine) {
    throw new Error(`Medicine with ID ${medicineId} not found`)
  }

  if (medicine.quantity_in_stock < quantity) {
    throw new Error(`Insufficient stock for ${medicine.medicine_name}`)
  }

  await tx.medicine.update({
    where: { id: medicineId },
    data: {
      quantity_in_stock: {
        decrement: quantity,
      },
    },
  })
}

async function restoreBatchStock(tx: any, medicineId: number, quantity: number) {
  const batches = await tx.batch.findMany({
    where: {
      medicine_id: medicineId,
      is_active: true,
    },
    orderBy: [{ expiry_date: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      quantity_remaining: true,
      quantity_received: true,
    },
  })
  let remaining = quantity

  for (const batch of batches) {
    if (remaining <= 0) break

    const availableSpace = batch.quantity_received - batch.quantity_remaining
    if (availableSpace <= 0) continue

    const restore = Math.min(availableSpace, remaining)

    await tx.batch.update({
      where: { id: batch.id },
      data: {
        quantity_remaining: {
          increment: restore,
        },
      },
    })

    remaining -= restore
  }

  if (remaining > 0) {
    return false
  }

  return true
}

async function restoreBatchStockById(tx: any, batchId: number, quantity: number) {
  const batch = await tx.batch.findFirst({
    where: {
      id: batchId,
    },
    select: {
      id: true,
      quantity_remaining: true,
      quantity_received: true,
    },
  }) as BatchStockRecord | null

  if (!batch) {
    throw new Error('Batch not found for stock restoration')
  }

  const availableSpace = batch.quantity_received - batch.quantity_remaining
  if (availableSpace < quantity) {
    throw new Error('Unable to restore batch stock')
  }

  await tx.batch.update({
    where: { id: batch.id },
    data: {
      quantity_remaining: {
        increment: quantity,
      },
      is_active: true,
    },
  })
}

function parseSaleId(rawId: string) {
  const saleId = parseInt(rawId, 10)
  return Number.isInteger(saleId) ? saleId : null
}

export async function GET() {
  try {
    const sales = await prisma.sale.findMany({
      include: {
        user: true,
        items: {
          include: {
            medicine: true,
          },
        },
      },
      orderBy: {
        sale_date: 'desc',
      },
    })

    const formatted = sales.map((sale) => ({
      id: sale.id,
      totalAmount: sale.total_amount,
      discountAmount: sale.discount_amount,
      finalAmount: sale.final_amount,
      paymentMethod: sale.payment_method,
      customerName: sale.customer_name,
      pharmacistName: sale.user?.name || sale.pharmacist_name,
      createdAt: sale.sale_date,
      items: sale.items.map((item) => ({
        id: item.id,
        medicineName: item.medicine.medicine_name,
        quantity: item.quantity,
        originalPrice: item.original_price,
        discountPercent: item.discount_percent,
        price: item.price,
      })),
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

    if (clientId) {
      const existing = await prisma.sale.findUnique({ where: { client_id: clientId } })
      if (existing) {
        return NextResponse.json({ success: true, saleId: existing.id })
      }
    }

    let sale
    try {
      sale = await prisma.$transaction(async (tx) => {
        const linkedUser = data.user_id
          ? await tx.user.findUnique({ where: { id: Number(data.user_id) } })
          : null

        for (const item of data.items) {
          const medicine = await tx.medicine.findUnique({
            where: { id: item.medicine_id },
            select: {
              id: true,
              medicine_name: true,
              quantity_in_stock: true,
              expiry_date: true,
            },
          })

          if (!medicine) {
            throw new Error(`Medicine with ID ${item.medicine_id} not found`)
          }

          if (new Date(medicine.expiry_date) < new Date()) {
            throw new Error(`${medicine.medicine_name} has expired`)
          }

          // Compute physical stock quantity to be consumed for this line
          let stockQuantity = item.quantity
          if (item.batch_id) {
            const target = await tx.promotionTarget.findFirst({
              where: { batch_id: Number(item.batch_id) },
              include: { promotion: true },
            })
            if (target?.promotion) {
              const rule = parsePromotionRule(target.promotion.rule)
              const buyQ = Number(rule.buyQuantity || 1)
              const getQ = Number(rule.getQuantity || 0)
              stockQuantity = item.quantity * (buyQ + getQ)
            }
          } else if (item.promotion && item.promotion.type === 'bogo' && item.promotion.rule) {
            const buyQ = Number(item.promotion.rule.buyQuantity || 1)
            const getQ = Number(item.promotion.rule.getQuantity || 0)
            stockQuantity = item.quantity * (buyQ + getQ)
          }

          if (medicine.quantity_in_stock < stockQuantity) {
            throw new Error(`Insufficient stock for ${medicine.medicine_name}`)
          }

          if (item.batch_id) {
            const targetBatch = await tx.batch.findUnique({
              where: { id: Number(item.batch_id) },
              select: {
                id: true,
                medicine_id: true,
                quantity_remaining: true,
                is_active: true,
              },
            })

            if (!targetBatch || targetBatch.medicine_id !== item.medicine_id) {
              throw new Error(`Target batch not found for ${medicine.medicine_name}`)
            }

            if (!targetBatch.is_active || targetBatch.quantity_remaining < stockQuantity) {
              throw new Error(`Insufficient batch stock for ${medicine.medicine_name}`)
            }

            continue
          }

          const promoBatchIds = await getPromotedBatchIdsForMedicine(tx, item.medicine_id)
          const regularBatches = (await getActiveBatchesForMedicine(tx, item.medicine_id)).filter(
            (batch) => !promoBatchIds.includes(batch.id)
          )
          const availableRegularStock = regularBatches.reduce(
            (sum, batch) => sum + batch.quantity_remaining,
            0
          )

          if (availableRegularStock > 0 && availableRegularStock < stockQuantity) {
            throw new Error(`Insufficient regular stock for ${medicine.medicine_name}`)
          }
        }

        const newSale = await tx.sale.create({
          data: {
            total_amount: data.total_amount,
            discount_amount: data.discount_amount,
            final_amount: data.final_amount,
            payment_method: data.payment_method,
            customer_name: data.customer_name?.trim() || null,
            pharmacist_name: linkedUser?.name || data.pharmacist_name || 'Unknown',
            user_id: linkedUser?.id || null,
            client_id: clientId,
          },
        })

        for (const item of data.items) {
          // Compute physical units to consume for this sale line
          let stockQuantity = item.quantity
          if (item.batch_id) {
            const target = await tx.promotionTarget.findFirst({
              where: { batch_id: Number(item.batch_id) },
              include: { promotion: true },
            })
            if (target?.promotion) {
              const rule = parsePromotionRule(target.promotion.rule)
              const buyQ = Number(rule.buyQuantity || 1)
              const getQ = Number(rule.getQuantity || 0)
              stockQuantity = item.quantity * (buyQ + getQ)
            }
          } else if (item.promotion && item.promotion.type === 'bogo' && item.promotion.rule) {
            const buyQ = Number(item.promotion.rule.buyQuantity || 1)
            const getQ = Number(item.promotion.rule.getQuantity || 0)
            stockQuantity = item.quantity * (buyQ + getQ)
          }

          let batchId: number | null = null

          if (item.batch_id) {
            batchId = await consumeSpecificBatchStock(tx, Number(item.batch_id), stockQuantity)
          } else {
            const promoBatchIds = await getPromotedBatchIdsForMedicine(tx, item.medicine_id)
            const regularBatches = (await getActiveBatchesForMedicine(tx, item.medicine_id)).filter(
              (batch) => !promoBatchIds.includes(batch.id)
            )

            if (regularBatches.length > 0) {
              batchId = await consumeBatchStock(tx, item.medicine_id, stockQuantity, promoBatchIds)
            }
          }

          if (!batchId) {
            await consumeMedicineOnlyStock(tx, item.medicine_id, stockQuantity)
          }

          if (batchId) {
            await tx.medicine.update({
              where: { id: item.medicine_id },
              data: {
                quantity_in_stock: {
                  decrement: stockQuantity,
                },
              },
            })
          }

          await tx.saleItem.create({
            // cast to any because Prisma client types need to be regenerated after schema changes
            data: ({
              sale_id: newSale.id,
              medicine_id: item.medicine_id,
              batch_id: batchId,
              quantity: item.quantity,
              stock_quantity: stockQuantity,
              original_price: item.original_price ?? item.price,
              discount_percent: item.discount_percent ?? 0,
              price: item.price,
            } as any),
          })
        }

        return newSale
      })
    } catch (err) {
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

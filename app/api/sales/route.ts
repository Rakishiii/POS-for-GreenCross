import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { SENIOR_PWD_PERCENT, saleDiscountError, seniorPromoTopUp } from '@/lib/discounts'
import { allowedUnitPrices, isAllowedLinePrice } from '@/lib/sale-pricing'
import { isPromotionActive } from '@/lib/promotions'
import { Prisma } from '@prisma/client'
import { buildPaginationMeta, parsePagination } from '@/lib/pagination'
import { getSalesDateRange } from '@/lib/dates'
import { getRequestActor } from '@/lib/server-auth'
import { productLabel } from '@/lib/product-label'
import {
  StockError,
  adjustMedicineStock,
  consumeBatchById,
  consumeFefoStock,
  type BatchAllocation,
  getActivePromotedBatchIds,
  getBatchUnitsPerSale,
  getSellableBatches,
  isBatchExpired,
} from '@/lib/batch-stock'

/** Problems with the sale itself (bad input, stock, expiry). Reported as 400 so offline sync does not retry them forever. */
class SaleError extends Error {}

type SaleItemInput = {
  medicine_id: number
  batch_id: number | null
  quantity: number
  original_price: number
  discount_percent: number
  price: number
}

function optionalText(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function parseItems(raw: unknown): SaleItemInput[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new SaleError('The sale has no items.')
  }

  return raw.map((item: any) => {
    const medicineId = Number(item?.medicine_id)
    const quantity = Number(item?.quantity)
    const price = Number(item?.price)
    const batchId = item?.batch_id ? Number(item.batch_id) : null

    if (!Number.isInteger(medicineId) || medicineId <= 0) throw new SaleError('Invalid product in sale.')
    if (!Number.isInteger(quantity) || quantity < 1) throw new SaleError('Item quantity must be a whole number of at least 1.')
    if (!Number.isFinite(price) || price < 0) throw new SaleError('Item price is invalid.')
    if (batchId !== null && (!Number.isInteger(batchId) || batchId <= 0)) throw new SaleError('Invalid batch in sale.')

    const originalPrice = Number(item?.original_price)
    const discountPercent = Number(item?.discount_percent)

    return {
      medicine_id: medicineId,
      batch_id: batchId,
      quantity,
      price,
      original_price: Number.isFinite(originalPrice) && originalPrice > 0 ? originalPrice : price,
      discount_percent: Number.isFinite(discountPercent) ? Math.max(0, Math.min(100, Math.round(discountPercent))) : 0,
    }
  })
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const { page, limit } = parsePagination(searchParams)
    const dateRange = getSalesDateRange(searchParams)
    const where: Prisma.SaleWhereInput =
      dateRange.start || dateRange.end
        ? {
            sale_date: {
              ...(dateRange.start ? { gte: dateRange.start } : {}),
              ...(dateRange.end ? { lt: dateRange.end } : {}),
            },
          }
        : {}

    const total = await prisma.sale.count({ where })
    const pagination = buildPaginationMeta(total, page, limit)
    const sales = await prisma.sale.findMany({
      where,
      include: {
        user: { select: { name: true } },
        items: { include: { medicine: { select: { medicine_name: true, strength: true, dosage_form: true } } } },
      },
      orderBy: { sale_date: 'desc' },
      skip: (pagination.page - 1) * limit,
      take: limit,
    })

    // Batch numbers, so one product sold from two batches shows as two distinguishable lines.
    const batchIds = sales.flatMap((sale) => sale.items.flatMap((item) => (item.batch_id ? [item.batch_id] : [])))
    const batchNumbers = new Map(
      (await prisma.batch.findMany({ where: { id: { in: batchIds } }, select: { id: true, batch_number: true } }))
        .map((batch) => [batch.id, batch.batch_number]),
    )
    const formatted = sales.map((sale) => ({
      id: sale.id,
      totalAmount: sale.total_amount,
      discountAmount: sale.discount_amount,
      finalAmount: sale.final_amount,
      paymentMethod: sale.payment_method,
      customerName: sale.customer_name,
      pharmacistName: sale.user?.name || sale.pharmacist_name,
      createdAt: sale.sale_date,
      status: sale.status,
      voidReason: sale.void_reason,
      voidedAt: sale.voided_at,
      prescriptionReference: sale.prescription_reference,
      prescriptionPatient: sale.prescription_patient,
      prescriptionDoctor: sale.prescription_doctor,
      amountReceived: sale.amount_received,
      changeAmount: sale.change_amount,
      paymentReference: sale.payment_reference,
      discountType: sale.discount_type,
      seniorPwdName: sale.senior_pwd_name,
      seniorPwdId: sale.senior_pwd_id,
      items: sale.items.map((item) => ({
        id: item.id,
        medicineName: productLabel(item.medicine),
        batchNumber: item.batch_id ? batchNumbers.get(item.batch_id) ?? null : null,
        quantity: item.quantity,
        originalPrice: item.original_price,
        discountPercent: item.discount_percent,
        costPriceAtSale: item.cost_price_at_sale,
        price: item.price,
      })),
    }))

    return NextResponse.json({
      items: formatted,
      pagination,
      filters: {
        preset: dateRange.preset,
        dateFrom: searchParams.get('dateFrom') || '',
        dateTo: searchParams.get('dateTo') || '',
      },
    })
  } catch (error) {
    console.error('Error fetching sales:', error)
    return NextResponse.json({ error: 'Failed to fetch sales' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = getRequestActor(request)
    const data = await request.json()

    if (!actor.id) {
      return NextResponse.json({ error: 'Your session has ended. Please log in again.' }, { status: 401 })
    }
    // The seller is always the logged-in user. A sale queued offline by someone else waits on the device
    // until that person logs in (409 OTHER_USER keeps it queued), so nobody can record sales under another name.
    if (data.user_id !== undefined && data.user_id !== null && Number(data.user_id) !== actor.id) {
      return NextResponse.json(
        { error: 'This sale was made by another user. It will be sent when they log in on this device.', code: 'OTHER_USER' },
        { status: 409 },
      )
    }

    const clientId = optionalText(data.client_id)
    const prescriptionReference = optionalText(data.prescription_reference)
    const prescriptionPatient = optionalText(data.prescription_patient)
    const prescriptionDoctor = optionalText(data.prescription_doctor)
    const items = parseItems(data.items)
    const totalAmount = Number(data.total_amount)
    const discountAmount = Number(data.discount_amount) || 0
    const finalAmount = Number(data.final_amount)
    const paymentMethod = optionalText(data.payment_method)

    if (!Number.isFinite(totalAmount) || !Number.isFinite(finalAmount) || totalAmount < 0 || finalAmount < 0) {
      throw new SaleError('Sale totals are invalid.')
    }
    if (!paymentMethod) throw new SaleError('Payment method is required.')

    // Each line's price must be a real price for that batch and role (SRP for cashiers), never what the browser made up.
    // shortcut: a sale queued offline is rejected here if its price changed before it synced.
    const priceFields = { selling_price: true, reseller_price: true, wholesaler_price: true } as const
    const [priceMedicines, priceBatches, priceTargets] = await Promise.all([
      prisma.medicine.findMany({ where: { id: { in: items.map((item) => item.medicine_id) } }, select: { id: true, medicine_name: true, ...priceFields } }),
      prisma.batch.findMany({ where: { id: { in: items.flatMap((item) => (item.batch_id ? [item.batch_id] : [])) } }, select: { id: true, medicine_id: true, ...priceFields } }),
      prisma.promotionTarget.findMany({
        where: { batch_id: { in: items.flatMap((item) => (item.batch_id ? [item.batch_id] : [])) } },
        select: { batch_id: true, promotion: { select: { type: true, value: true, active: true, start_date: true, end_date: true } } },
      }),
    ])
    // Promo lines (percent or fixed off) and their SRP, for the Senior/PWD "whichever is bigger" rule.
    const promoLines: Array<{ price: number; quantity: number; regularPrice: number }> = []
    for (const item of items) {
      const medicine = priceMedicines.find((entry) => entry.id === item.medicine_id)
      if (!medicine) throw new SaleError(`Product with ID ${item.medicine_id} not found`)
      const batch = item.batch_id ? priceBatches.find((entry) => entry.id === item.batch_id && entry.medicine_id === item.medicine_id) ?? null : null
      if (item.batch_id && !batch) throw new SaleError(`Batch not found for ${medicine.medicine_name}.`)
      const promotions = priceTargets
        .filter((target) => target.batch_id === item.batch_id && isPromotionActive(target.promotion))
        .map((target) => target.promotion)
      const allowed = allowedUnitPrices({ medicine, batch, promotions, role: actor.role })
      if (!isAllowedLinePrice(item.price, item.discount_percent, allowed)) {
        throw new SaleError(`The price of ${medicine.medicine_name} has changed or is not allowed. Remove it and add it again.`)
      }
      if (promotions.some((promotion) => promotion.type === 'percent' || promotion.type === 'fixed')) {
        promoLines.push({ price: item.price, quantity: item.quantity, regularPrice: allowed[0] })
      }
    }

    // Re-check the screen's math and the role's discount limit; never trust the totals the browser sends.
    const itemsSubtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0)
    if (Math.abs(itemsSubtotal - totalAmount) > 0.01) throw new SaleError('Sale totals do not match the items.')
    // Items sold from a batch in a running promotion already have their promo price; the whole-sale discount skips them.
    const promoBatchIds = new Set<number>()
    for (const medicineId of new Set(items.filter((item) => item.batch_id).map((item) => item.medicine_id))) {
      for (const batchId of await getActivePromotedBatchIds(prisma, medicineId)) promoBatchIds.add(batchId)
    }
    const discountableSubtotal = items.reduce(
      (sum, item) => (item.batch_id && promoBatchIds.has(item.batch_id) ? sum : sum + item.price * item.quantity),
      0,
    )
    if (items.some((item) => item.discount_percent > 0 && item.batch_id && promoBatchIds.has(item.batch_id))) {
      throw new SaleError('Promo items cannot get another discount.')
    }
    // Only the POS's discount types exist, and a whole-sale discount always has one.
    const requestedDiscountType = data.discount_type ?? null
    if (requestedDiscountType !== null && requestedDiscountType !== 'senior' && requestedDiscountType !== 'custom') {
      throw new SaleError('Unknown discount type.')
    }
    if (discountAmount > 0 && requestedDiscountType === null) throw new SaleError('Choose a discount type for this discount.')
    const promoTopUp = requestedDiscountType === 'senior' ? seniorPromoTopUp(promoLines) : 0
    // Senior/PWD is always exactly 20% (promo items: whichever is bigger), never a typed amount.
    if (requestedDiscountType === 'senior') {
      const expectedSenior = discountableSubtotal * (SENIOR_PWD_PERCENT / 100) + promoTopUp
      if (Math.abs(discountAmount - expectedSenior) > 0.01) {
        throw new SaleError(`Senior/PWD discount must be exactly 20% (₱${expectedSenior.toFixed(2)} for this sale).`)
      }
    }
    const discountError = saleDiscountError(totalAmount, discountableSubtotal, discountAmount, finalAmount, actor.role, promoTopUp)
    if (discountError) throw new SaleError(discountError)
    if (discountAmount > 0 && items.some((item) => item.discount_percent > 0)) {
      throw new SaleError('Only one discount per sale: remove the item discount or the whole-sale discount.')
    }

    // Cash: amount received must cover the total; the server works out the change.
    // shortcut: a missing amount is still accepted so sales queued offline before this update can sync.
    const isCash = paymentMethod.toLowerCase() === 'cash'
    const amountReceived = isCash && data.amount_received !== undefined && data.amount_received !== null
      ? Number(data.amount_received)
      : null
    if (amountReceived !== null && (!Number.isFinite(amountReceived) || amountReceived < finalAmount - 0.005)) {
      throw new SaleError('Amount received is less than the total.')
    }
    const changeAmount = amountReceived !== null ? Math.round((amountReceived - finalAmount) * 100) / 100 : null

    const paymentReference = optionalText(data.payment_reference)?.slice(0, 100) ?? null
    if (paymentMethod.toLowerCase() === 'gcash' && !paymentReference) {
      throw new SaleError('GCash reference number is required.')
    }

    const discountType = data.discount_type === 'senior' || data.discount_type === 'custom' ? data.discount_type : null
    const seniorPwdName = discountType === 'senior' ? optionalText(data.senior_pwd_name)?.slice(0, 100) ?? null : null
    const seniorPwdId = discountType === 'senior' ? optionalText(data.senior_pwd_id)?.slice(0, 100) ?? null : null
    if (discountType === 'senior' && discountAmount > 0 && (!seniorPwdName || !seniorPwdId)) {
      throw new SaleError('Senior/PWD discount needs the customer name and ID number.')
    }

    // A sale made offline keeps the time it was made, so it lands in the right day's shift and report.
    // A device clock that is ahead, or a time over 7 days old, is not trusted: those use the time received.
    // shortcut: the time received is not stored separately; add a column if the owner wants both.
    const soldAt = typeof data.sold_at === 'string' ? new Date(data.sold_at) : null
    const saleDate = soldAt && !Number.isNaN(soldAt.getTime()) && soldAt.getTime() <= Date.now() + 5 * 60_000 && soldAt.getTime() >= Date.now() - 7 * 86_400_000
      ? soldAt
      : undefined

    // Offline sales are re-sent with the same client_id; never record them twice.
    if (clientId) {
      const existing = await prisma.sale.findUnique({ where: { client_id: clientId }, select: { id: true } })
      if (existing) return NextResponse.json({ success: true, saleId: existing.id })
    }

    let sale
    try {
      sale = await prisma.$transaction(async (tx) => {
        const linkedUser = await tx.user.findUnique({ where: { id: actor.id! }, select: { id: true, name: true } })

        const newSale = await tx.sale.create({
          data: {
            total_amount: totalAmount,
            discount_amount: discountAmount,
            final_amount: finalAmount,
            payment_method: paymentMethod,
            customer_name: optionalText(data.customer_name),
            pharmacist_name: linkedUser?.name || actor.name || 'Unknown',
            user_id: linkedUser?.id ?? null,
            client_id: clientId,
            prescription_reference: prescriptionReference,
            prescription_patient: prescriptionPatient,
            prescription_doctor: prescriptionDoctor,
            amount_received: amountReceived,
            change_amount: changeAmount,
            payment_reference: paymentReference,
            discount_type: discountAmount > 0 ? discountType : null,
            senior_pwd_name: seniorPwdName,
            senior_pwd_id: seniorPwdId,
            sale_date: saleDate,
          },
        })

        // Each line is checked and deducted in one pass. Any error rolls back the whole sale.
        for (const item of items) {
          const medicine = await tx.medicine.findUnique({
            where: { id: item.medicine_id },
            select: {
              medicine_name: true,
              quantity_in_stock: true,
              expiry_date: true,
              cost_price: true,
            },
          })

          if (!medicine) throw new SaleError(`Product with ID ${item.medicine_id} not found`)

          const unitsPerSale = item.batch_id ? await getBatchUnitsPerSale(tx, item.batch_id) : 1
          const stockQuantity = item.quantity * unitsPerSale

          if (medicine.quantity_in_stock < stockQuantity) {
            throw new SaleError(`Insufficient stock for ${medicine.medicine_name}`)
          }

          let usedBatch: { id: number; cost_price: number } | null
          let allocations: BatchAllocation[]

          if (item.batch_id) {
            const batch = await tx.batch.findUnique({
              where: { id: item.batch_id },
              select: { medicine_id: true, expiry_date: true },
            })
            if (!batch || batch.medicine_id !== item.medicine_id) {
              throw new SaleError(`Target batch not found for ${medicine.medicine_name}`)
            }
            if (isBatchExpired(batch.expiry_date)) throw new SaleError(`${medicine.medicine_name} has expired. Pull it from the shelf.`)
            usedBatch = await consumeBatchById(tx, item.batch_id, stockQuantity)
            allocations = [{ batch_id: item.batch_id, quantity: stockQuantity }]
          } else {
            // Without a chosen batch, sell from regular stock only; promo batches stay reserved.
            const promoBatchIds = await getActivePromotedBatchIds(tx, item.medicine_id)
            const regularBatches = await getSellableBatches(tx, item.medicine_id, promoBatchIds)
            const regularStock = regularBatches.reduce((sum, batch) => sum + batch.quantity_remaining, 0)

            if (regularStock <= 0) {
              throw new SaleError(`No sellable stock for ${medicine.medicine_name}. Expired batches cannot be sold; add a new batch.`)
            }
            if (regularStock < stockQuantity) {
              throw new SaleError(`Insufficient regular stock for ${medicine.medicine_name}`)
            }
            const consumed = await consumeFefoStock(tx, item.medicine_id, stockQuantity, { excludedBatchIds: promoBatchIds })
            usedBatch = consumed.firstBatch
            allocations = consumed.allocations
          }

          await adjustMedicineStock(tx, item.medicine_id, -stockQuantity)

          await tx.saleItem.create({
            data: {
              sale_id: newSale.id,
              medicine_id: item.medicine_id,
              batch_id: usedBatch?.id ?? null,
              quantity: item.quantity,
              stock_quantity: stockQuantity,
              original_price: item.original_price,
              discount_percent: item.discount_percent,
              cost_price_at_sale: Number(usedBatch?.cost_price ?? medicine.cost_price ?? 0),
              price: item.price,
              batches: { create: allocations },
            },
          })
        }

        return newSale
      })
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002' && clientId) {
        const existing = await prisma.sale.findUnique({ where: { client_id: clientId }, select: { id: true } })
        if (existing) return NextResponse.json({ success: true, saleId: existing.id })
      }
      throw err
    }

    return NextResponse.json({ success: true, saleId: sale.id })
  } catch (error) {
    if (error instanceof SaleError || error instanceof StockError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error('Sale error:', error)
    return NextResponse.json({ error: 'Failed to complete sale' }, { status: 500 })
  }
}

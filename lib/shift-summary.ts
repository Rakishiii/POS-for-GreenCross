import { prisma } from '@/lib/prisma'
import { roundMoney } from '@/lib/format'
import { itemDiscount } from '@/lib/sales-report'

/** Sales totals for one business day, shared by the shift-close screen, the close action and the printout. */
export async function calculateDaySummary(start: Date, end: Date) {
  const sales = await prisma.sale.findMany({
    where: { sale_date: { gte: start, lt: end } },
    select: {
      status: true,
      payment_method: true,
      final_amount: true,
      discount_amount: true,
      items: { select: { quantity: true, stock_quantity: true, cost_price_at_sale: true, original_price: true, price: true } },
    },
  })

  let cashTotal = 0
  let nonCashTotal = 0
  let totalDiscounts = 0
  let voidedTotal = 0
  let costOfGoods = 0
  let transactionCount = 0
  let voidedCount = 0

  for (const sale of sales) {
    if (sale.status === 'VOIDED') {
      voidedTotal += sale.final_amount
      voidedCount += 1
      continue
    }

    transactionCount += 1
    totalDiscounts += sale.discount_amount
    if (sale.payment_method.trim().toLowerCase() === 'cash') {
      cashTotal += sale.final_amount
    } else {
      nonCashTotal += sale.final_amount
    }

    for (const item of sale.items) {
      totalDiscounts += itemDiscount(item)
      costOfGoods += Number(item.cost_price_at_sale || 0) * Number(item.stock_quantity || item.quantity || 0)
    }
  }

  const totalSales = roundMoney(cashTotal + nonCashTotal)

  return {
    cashExpected: roundMoney(cashTotal),
    cashTotal: roundMoney(cashTotal),
    nonCashTotal: roundMoney(nonCashTotal),
    totalSales,
    totalDiscounts: roundMoney(totalDiscounts),
    voidedSales: roundMoney(voidedTotal),
    transactionCount,
    voidedCount,
    costOfGoods: roundMoney(costOfGoods),
    grossProfit: roundMoney(totalSales - costOfGoods),
  }
}

export function getShiftCloseHistory(start: Date, end: Date) {
  return prisma.shiftClose.findMany({
    where: { opened_at: { gte: start, lt: end } },
    orderBy: { closed_at: 'desc' },
    select: {
      id: true,
      opened_at: true,
      closed_at: true,
      cashier_name: true,
      opening_cash: true,
      cash_expected: true,
      cash_counted: true,
      cash_difference: true,
      non_cash_total: true,
      total_sales: true,
      total_discounts: true,
      voided_sales: true,
      transaction_count: true,
      voided_count: true,
      notes: true,
    },
  })
}

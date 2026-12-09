import { prisma } from '@/lib/prisma'
import { roundMoney } from '@/lib/format'
import { getCurrentMonthKey } from '@/lib/dates'
import { productLabel } from '@/lib/product-label'

const MONTH_PATTERN = /^(\d{4})-(\d{2})$/

/** Peso discount given on one sale line (item-level %), so every report counts it the same way. */
export function itemDiscount(item: { quantity: number; original_price: number; price: number }) {
  const price = Number(item.price || 0)
  const originalPrice = Number(item.original_price || price)
  return Math.max(0, originalPrice - price) * Number(item.quantity || 0)
}

export type MonthlySalesReport = {
  month: string
  monthLabel: string
  start: Date
  end: Date
  totalSales: number
  cashSales: number
  nonCashSales: number
  voidedSales: number
  totalDiscounts: number
  costOfGoods: number
  grossProfit: number
  completedTransactions: number
  voidedTransactions: number
  topMedicines: Array<{
    medicineId: number
    medicineName: string
    quantity: number
    revenue: number
  }>
}

export { getCurrentMonthKey } from '@/lib/dates'

export function parseMonthRange(rawMonth: string | null) {
  const month = rawMonth || getCurrentMonthKey()
  const match = MONTH_PATTERN.exec(month)

  if (!match) {
    return { ok: false, error: 'Month must use YYYY-MM format.' } as const
  }

  const year = Number(match[1])
  const monthIndex = Number(match[2]) - 1
  if (year < 2000 || year > 2100 || monthIndex < 0 || monthIndex > 11) {
    return { ok: false, error: 'Enter a valid month.' } as const
  }

  const start = new Date(year, monthIndex, 1)
  const end = new Date(year, monthIndex + 1, 1)

  return {
    ok: true,
    month,
    start,
    end,
    monthLabel: start.toLocaleDateString('en-PH', {
      year: 'numeric',
      month: 'long',
    }),
  } as const
}

export async function loadMonthlySalesReport(rawMonth: string | null, options: { topLimit?: number } = {}) {
  const range = parseMonthRange(rawMonth)
  if (!range.ok) return { error: range.error } as const

  const sales = await prisma.sale.findMany({
    where: {
      sale_date: {
        gte: range.start,
        lt: range.end,
      },
    },
    orderBy: { sale_date: 'asc' },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          role: true,
        },
      },
      items: {
        include: {
          medicine: {
            select: {
              id: true,
              medicine_name: true,
              strength: true,
              dosage_form: true,
              is_active: true,
            },
          },
        },
      },
    },
  })

  const completedSales = sales.filter((sale) => sale.status !== 'VOIDED')
  const voidedSales = sales.filter((sale) => sale.status === 'VOIDED')
  const medicineTotals = new Map<number, {
    medicineId: number
    medicineName: string
    quantity: number
    revenue: number
  }>()

  let totalSales = 0
  let cashSales = 0
  let nonCashSales = 0
  let totalDiscounts = 0
  let costOfGoods = 0

  for (const sale of completedSales) {
    totalSales += sale.final_amount
    totalDiscounts += sale.discount_amount

    if (sale.payment_method.trim().toLowerCase() === 'cash') {
      cashSales += sale.final_amount
    } else {
      nonCashSales += sale.final_amount
    }

    for (const item of sale.items) {
      const quantity = Number(item.quantity || 0)
      const stockQuantity = Number(item.stock_quantity || quantity)
      const price = Number(item.price || 0)
      const itemRevenue = price * quantity

      totalDiscounts += itemDiscount(item)
      costOfGoods += Number(item.cost_price_at_sale || 0) * stockQuantity

      const current = medicineTotals.get(item.medicine_id) ?? {
        medicineId: item.medicine_id,
        medicineName: productLabel(item.medicine) + (item.medicine.is_active ? '' : ' (deleted)'),
        quantity: 0,
        revenue: 0,
      }
      current.quantity += quantity
      current.revenue += itemRevenue
      medicineTotals.set(item.medicine_id, current)
    }
  }

  const report: MonthlySalesReport = {
    month: range.month,
    monthLabel: range.monthLabel,
    start: range.start,
    end: range.end,
    totalSales: roundMoney(totalSales),
    cashSales: roundMoney(cashSales),
    nonCashSales: roundMoney(nonCashSales),
    voidedSales: roundMoney(voidedSales.reduce((sum, sale) => sum + sale.final_amount, 0)),
    totalDiscounts: roundMoney(totalDiscounts),
    costOfGoods: roundMoney(costOfGoods),
    grossProfit: roundMoney(totalSales - costOfGoods),
    completedTransactions: completedSales.length,
    voidedTransactions: voidedSales.length,
    topMedicines: Array.from(medicineTotals.values())
      .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue || a.medicineName.localeCompare(b.medicineName))
      .slice(0, options.topLimit ?? 10),
  }

  return {
    report,
    sales,
  } as const
}

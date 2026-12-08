import { parseDateKey, parseDateOnlyEndOfDay } from '@/lib/dates'

/**
 * A promotion runs from the start of its start date to the end of its end date, in local time.
 * Date-only values used to be stored as UTC midnight, which made a promo ending "today" stop at 8 AM in Manila.
 */
export function promotionDateRange(start: unknown, end: unknown) {
  const toDate = (value: unknown, endOfDay: boolean) => {
    if (value === null || value === undefined || value === '') return null
    const dateOnly = endOfDay ? parseDateOnlyEndOfDay(value) : parseDateKey(value)
    if (dateOnly) return dateOnly
    const parsed = new Date(String(value))
    return Number.isNaN(parsed.getTime()) ? undefined : parsed
  }
  return { start: toDate(start, false), end: toDate(end, true) }
}

/** A fixed peso discount must leave every targeted batch above ₱0. */
export async function fixedPromotionPriceError(type: string, value: unknown, batchIds: number[]) {
  if (type !== 'fixed' || batchIds.length === 0) return null
  const { prisma } = await import('@/lib/prisma')
  const tooCheap = await prisma.batch.findMany({
    where: { id: { in: batchIds }, selling_price: { lte: Number(value) } },
    select: { batch_number: true, selling_price: true, medicine: { select: { medicine_name: true } } },
  })
  if (tooCheap.length === 0) return null
  const names = tooCheap.map((batch) => `${batch.medicine.medicine_name} batch #${batch.batch_number} (₱${batch.selling_price.toFixed(2)})`).join(', ')
  return `A ₱${Number(value).toFixed(2)} discount would make these free or negative: ${names}.`
}

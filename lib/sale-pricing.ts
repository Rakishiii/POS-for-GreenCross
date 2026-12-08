import { roleAtLeast } from './roles' // relative so the .check.ts file runs under plain ts-node

type PriceSource = { selling_price: number; reseller_price: number; wholesaler_price: number }

/** The only item-level discount the POS offers ("20% off"). */
export const LINE_DISCOUNT_PERCENT = 20

/** First positive price, same fallback order as the POS screen. */
function pickPrice(...values: Array<number | null | undefined>) {
  for (const value of values) {
    const parsed = Number(value)
    if (Number.isFinite(parsed) && parsed > 0) return parsed
  }
  return 0
}

/**
 * Unit prices a line may be sold at, before any item "20% off":
 * SRP for everyone; Manager and Admin may also use reseller and wholesaler prices.
 * Promo batches also allow the promo price worked out from those.
 */
export function allowedUnitPrices(input: {
  medicine: PriceSource
  batch: PriceSource | null
  promotions: Array<{ type: string; value: number | null }>
  role: string | null | undefined
}) {
  const { medicine, batch, promotions, role } = input
  const bases = [pickPrice(batch?.selling_price, medicine.selling_price)]
  if (roleAtLeast(role, 'Manager')) {
    bases.push(pickPrice(batch?.reseller_price, medicine.reseller_price, batch?.selling_price, medicine.selling_price))
    bases.push(pickPrice(batch?.wholesaler_price, medicine.wholesaler_price, batch?.selling_price, medicine.selling_price))
  }

  const prices = [...bases]
  for (const promotion of promotions) {
    const value = Number(promotion.value) || 0
    for (const base of bases) {
      if (promotion.type === 'percent' && value) prices.push(Math.max(0, base * (1 - value / 100)))
      if (promotion.type === 'fixed' && value) prices.push(Math.max(0, base - value))
    }
  }
  return prices
}

/** True when the line's price matches an allowed price, with or without the item "20% off". */
export function isAllowedLinePrice(price: number, discountPercent: number, allowed: number[]) {
  if (discountPercent !== 0 && discountPercent !== LINE_DISCOUNT_PERCENT) return false
  return allowed.some((base) => Math.abs(base * (1 - discountPercent / 100) - price) <= 0.01)
}

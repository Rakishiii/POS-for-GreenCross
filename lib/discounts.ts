import { roleAtLeast } from './roles'

/** Highest whole-sale discount % a role may give: Cashiers 20% (covers Senior/PWD), Manager and Admin 100%. */
export function maxSaleDiscountPercent(role: string | null | undefined) {
  return roleAtLeast(role, 'Manager') ? 100 : 20
}

export const SENIOR_PWD_PERCENT = 20

/**
 * Senior/PWD get whichever is bigger on a promo item: the promo or 20% off the regular price, never both.
 * The line keeps its promo price; this is the extra amount the whole-sale discount adds to reach 20% off.
 * shortcut: buy-X-take-Y promos are left out (they keep the promo), add them if a store runs weak BOGO deals.
 */
export function seniorPromoTopUp(lines: Array<{ price: number; quantity: number; regularPrice: number }>) {
  return lines.reduce(
    (sum, line) => sum + Math.max(0, line.price - line.regularPrice * (1 - SENIOR_PWD_PERCENT / 100)) * line.quantity,
    0,
  )
}

/**
 * Why a sale's totals are not allowed, or null when they are. Used by the POS screen and the sales API.
 * discountableSubtotal leaves out promo items: a whole-sale discount never stacks on a promo price.
 * promoTopUp is seniorPromoTopUp() for Senior/PWD sales, 0 otherwise.
 */
export function saleDiscountError(
  subtotal: number,
  discountableSubtotal: number,
  discountAmount: number,
  finalAmount: number,
  role: string | null | undefined,
  promoTopUp = 0,
) {
  // Owner rule: never more than 99% off the non-promo items, so nothing is given away free.
  const maxPercent = Math.min(99, maxSaleDiscountPercent(role))
  if (discountAmount < 0) return 'Discount cannot be negative.'
  if (discountAmount > 0 && discountableSubtotal <= 0 && promoTopUp <= 0) return 'Promo items cannot get another discount.'
  if (discountAmount > discountableSubtotal * (maxPercent / 100) + promoTopUp + 0.01) {
    return maxPercent < 99
      ? `Cashiers can give up to ${maxPercent}% off. Ask a manager for more.`
      : 'The discount can be at most 99% of the items without a promo.'
  }
  if (Math.abs(subtotal - discountAmount - finalAmount) > 0.01) return 'Sale totals do not add up.'
  if (finalAmount <= 0) return 'Sale total must be more than ₱0.'
  return null
}

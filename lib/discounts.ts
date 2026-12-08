import { roleAtLeast } from '@/lib/roles'

/** Highest whole-sale discount % a role may give: Cashiers 20% (covers Senior/PWD), Manager and Admin 100%. */
export function maxSaleDiscountPercent(role: string | null | undefined) {
  return roleAtLeast(role, 'Manager') ? 100 : 20
}

/** Why a sale's totals are not allowed, or null when they are. Used by the POS screen and the sales API. */
export function saleDiscountError(subtotal: number, discountAmount: number, finalAmount: number, role: string | null | undefined) {
  const maxPercent = maxSaleDiscountPercent(role)
  if (discountAmount < 0) return 'Discount cannot be negative.'
  if (discountAmount > subtotal * (maxPercent / 100) + 0.01) {
    return maxPercent < 100
      ? `Cashiers can give up to ${maxPercent}% off. Ask a manager for more.`
      : 'Discount cannot be more than the sale total.'
  }
  if (Math.abs(subtotal - discountAmount - finalAmount) > 0.01) return 'Sale totals do not add up.'
  if (finalAmount <= 0) return 'Sale total must be more than ₱0.'
  return null
}

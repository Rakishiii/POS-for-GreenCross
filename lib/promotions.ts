export type PromotionType = 'percent' | 'fixed' | 'bogo'

export type PromotionRule = {
  expiryWithinDays?: number
  expiryCutoffDate?: string
  buyQuantity?: number
  getQuantity?: number
}

export function parsePromotionRule(rule: string | null | undefined): PromotionRule {
  if (!rule) return {}

  try {
    const parsed = JSON.parse(rule)
    if (parsed && typeof parsed === 'object') {
      return parsed as PromotionRule
    }
  } catch {
    // ignore malformed rule text
  }

  return {}
}

export function serializePromotionRule(rule: unknown): string | null {
  if (!rule || (typeof rule === 'object' && Object.keys(rule as Record<string, unknown>).length === 0)) {
    return null
  }

  try {
    return JSON.stringify(rule)
  } catch {
    return null
  }
}

export function isPromotionActive(promotion: {
  active: boolean
  start_date: Date | null
  end_date: Date | null
}) {
  if (!promotion.active) return false

  const now = new Date()
  if (promotion.start_date && promotion.start_date > now) return false
  if (promotion.end_date && promotion.end_date < now) return false

  return true
}

export function isWithinDays(date: Date, days: number) {
  const now = new Date()
  const diffMs = date.getTime() - now.getTime()
  const diffDays = diffMs / (1000 * 60 * 60 * 24)
  return diffDays >= 0 && diffDays <= days
}

/** Why a promotion's discount value is not allowed, or null. Same rule on the form and the server. */
export function promotionValueError(type: string, value: unknown) {
  if (type === 'bogo') return null
  const amount = Number(value)
  if (value === null || value === undefined || value === '' || !Number.isFinite(amount)) return 'Enter the discount.'
  if (type === 'percent' && (amount <= 0 || amount >= 100)) return 'Enter a percent from 1 to 99.'
  if (type === 'fixed' && amount <= 0) return 'Enter a discount amount above ₱0.'
  return null
}

/** Why start/end dates are not allowed, or null. Dates are YYYY-MM-DD; the end date is inclusive. */
export function promotionDatesError(start: string | null | undefined, end: string | null | undefined) {
  if (start && end && end < start) return 'The end date must be on or after the start date.'
  return null
}

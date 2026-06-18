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

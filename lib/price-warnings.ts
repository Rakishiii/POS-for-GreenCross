/**
 * Price combinations that are usually a typing mistake. Shown as a "Save anyway?" confirmation
 * on Add batch and the product form, never as a hard block (special cases do exist).
 */
export function priceWarnings(input: {
  cost: number
  selling: number
  wholesaler?: number
  reseller?: number
  /** The product's current selling price, when there is one. */
  previousSelling?: number
}) {
  const { cost, selling, wholesaler = 0, reseller = 0, previousSelling = 0 } = input
  const peso = (value: number) => `₱${value.toFixed(2)}`
  const warnings: string[] = []

  if (previousSelling > 0 && selling > 0 && Math.abs(selling - previousSelling) / previousSelling > 0.5) {
    warnings.push(`The selling price ${peso(selling)} is very different from the current price ${peso(previousSelling)}.`)
  }
  if (cost > 0 && selling > 0 && cost > selling) {
    warnings.push(`The cost ${peso(cost)} is higher than the selling price ${peso(selling)}, so each sale loses money.`)
  }
  if (wholesaler > 0 && selling > 0 && wholesaler > selling) {
    warnings.push(`The wholesaler price ${peso(wholesaler)} is higher than the SRP ${peso(selling)}.`)
  }
  if (reseller > 0 && selling > 0 && reseller > selling) {
    warnings.push(`The reseller price ${peso(reseller)} is higher than the SRP ${peso(selling)}.`)
  }
  return warnings
}

/** True when a YYYY-MM-DD date is before today (local time). */
export function isPastDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return value < today
}

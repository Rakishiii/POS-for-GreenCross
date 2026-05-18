export function isValidEmail(input: unknown) {
  if (typeof input !== 'string') return false
  const s = input.trim().toLowerCase()
  // simple email check
  return /^\S+@\S+\.\S+$/.test(s)
}

export function isValidPassword(input: unknown) {
  if (typeof input !== 'string') return false
  return input.length >= 6
}

export function sanitizeString(input: unknown) {
  if (typeof input !== 'string') return ''
  return input.trim()
}

export const MAX_STOCK_QUANTITY = 1_000_000

export function parseIntegerInRange(
  input: unknown,
  label: string,
  options: { min?: number; max?: number } = {}
) {
  const min = options.min ?? 0
  const max = options.max ?? MAX_STOCK_QUANTITY
  const value =
    typeof input === 'number'
      ? input
      : typeof input === 'string' && input.trim() !== ''
        ? Number(input)
        : NaN

  if (!Number.isInteger(value)) {
    return { error: `${label} must be a whole number.` }
  }

  if (value < min) {
    return { error: `${label} must be at least ${min}.` }
  }

  if (value > max) {
    return { error: `${label} is too high. Maximum allowed is ${max.toLocaleString()}.` }
  }

  return { value }
}

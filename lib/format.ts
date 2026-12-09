// Shared display helpers. Intl formatters are expensive to construct, so they
// are created once per module instead of once per rendered row.

const currencyFormatter = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })
const numberFormatter = new Intl.NumberFormat('en-PH')
const shortDateFormatter = new Intl.DateTimeFormat('en-PH', { year: 'numeric', month: 'short', day: 'numeric' })
const longDateFormatter = new Intl.DateTimeFormat('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })
const dateTimeFormatter = new Intl.DateTimeFormat('en-PH', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
const timeFormatter = new Intl.DateTimeFormat('en-PH', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

type DateInput = string | number | Date | null | undefined

function toDate(value: DateInput) {
  if (value === null || value === undefined || value === '') return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/** Pesos to 2 decimals, so sums like 0.1 + 0.2 don't save as 0.30000000000000004. */
export function roundMoney(value: number) {
  return Math.round(value * 100) / 100
}

/** Audit values: stray float noise in old money entries shows as 2 decimals. */
export function formatAuditValue(value: unknown) {
  return typeof value === 'number' && !Number.isInteger(value) ? String(roundMoney(value)) : String(value)
}

export function formatCurrency(value: number | null | undefined) {
  return currencyFormatter.format(Number(value) || 0)
}

export function formatNumber(value: number | null | undefined) {
  return numberFormatter.format(Number(value) || 0)
}

export function formatDate(value: DateInput, fallback = 'N/A') {
  const date = toDate(value)
  return date ? shortDateFormatter.format(date) : fallback
}

export function formatLongDate(value: DateInput, fallback = 'N/A') {
  const date = toDate(value)
  return date ? longDateFormatter.format(date) : fallback
}

export function formatDateTime(value: DateInput, fallback = 'N/A') {
  const date = toDate(value)
  return date ? dateTimeFormatter.format(date) : fallback
}

export function formatTime(value: DateInput, fallback = '') {
  const date = toDate(value)
  return date ? timeFormatter.format(date) : fallback
}

// Products created with "no expiry" are stored with this far-future date.
export function isNoExpiry(value: DateInput) {
  const date = toDate(value)
  return !!date && date.getFullYear() >= 9999
}

export function formatExpiry(value: DateInput) {
  return isNoExpiry(value) ? 'No expiry' : formatDate(value)
}

/**
 * generic_names is stored as JSON text, but older rows may hold a
 * comma-separated string, and API responses may already hold an array.
 */
export function parseGenericNames(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((entry) => String(entry ?? '').trim()).filter(Boolean)
  if (typeof value !== 'string' || !value.trim()) return []

  try {
    const parsed = JSON.parse(value)
    if (Array.isArray(parsed)) return parsed.map((entry) => String(entry ?? '').trim()).filter(Boolean)
    if (typeof parsed === 'string' && parsed.trim()) return [parsed.trim()]
  } catch {
    // fall through to comma-separated parsing
  }

  return value.split(',').map((entry) => entry.trim()).filter(Boolean)
}

export function getGenericDisplay(medicine: { generic_names?: unknown; generic_name?: string | null }) {
  const names = parseGenericNames(medicine.generic_names)
  return names.length > 0 ? names.join(', ') : medicine.generic_name || ''
}

/** "1 sale", "3 sales". */
export function plural(count: number, word: string, pluralWord = `${word}s`) {
  return `${count} ${count === 1 ? word : pluralWord}`
}

export function startOfToday(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

/** Parses a strict YYYY-MM-DD value as a local date at midnight. */
export function parseDateKey(value: unknown) {
  if (typeof value !== 'string') return null

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)

  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null
  }

  return date
}

/** Parses YYYY-MM-DD as the last millisecond of that local day. */
export function parseDateOnlyEndOfDay(value: unknown) {
  const date = parseDateKey(value)
  if (!date) return null
  date.setHours(23, 59, 59, 999)
  return date
}

export type SalesPreset = 'today' | 'week' | 'month' | 'all' | 'custom'

const SALES_PRESET_LABELS: Record<SalesPreset, string> = {
  today: 'Today',
  week: 'This week',
  month: 'This month',
  all: 'All history',
  custom: 'Date range',
}

/** Date range used by the sales history screen and its printout. */
export function getSalesDateRange(searchParams: URLSearchParams) {
  const rawPreset = searchParams.get('preset') || 'today'
  const preset = (rawPreset in SALES_PRESET_LABELS ? rawPreset : 'today') as SalesPreset
  const now = new Date()

  if (preset === 'all') return { preset, label: SALES_PRESET_LABELS.all, start: null, end: null }

  if (preset === 'custom') {
    const start = parseDateKey(searchParams.get('dateFrom'))
    const selectedEnd = parseDateKey(searchParams.get('dateTo'))
    const end = selectedEnd ? new Date(selectedEnd) : null
    if (end) end.setDate(end.getDate() + 1)
    return { preset, label: SALES_PRESET_LABELS.custom, start, end }
  }

  let start = startOfToday(now)
  if (preset === 'week') {
    start.setDate(start.getDate() - start.getDay())
  } else if (preset === 'month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1)
  }

  return { preset, label: SALES_PRESET_LABELS[preset], start, end: null as Date | null }
}

export function getCurrentMonthKey(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

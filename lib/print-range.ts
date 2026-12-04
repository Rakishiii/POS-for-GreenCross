import { getLocalDateInputValue } from '@/lib/shift-date'
import { parseDateKey } from '@/lib/dates'

/**
 * Reads ?from=YYYY-MM-DD&to=YYYY-MM-DD for printed reports.
 * Defaults to the last `defaultDays` days ending today.
 */
export function readPrintDateRange(searchParams: { from?: string; to?: string }, defaultDays = 30) {
  const today = new Date()
  const defaultFrom = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (defaultDays - 1))

  const fromDate = parseDateKey(searchParams.from) ?? defaultFrom
  const toDate = parseDateKey(searchParams.to) ?? new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const [start, last] = fromDate <= toDate ? [fromDate, toDate] : [toDate, fromDate]
  const end = new Date(last)
  end.setDate(end.getDate() + 1)

  return {
    start,
    end,
    from: getLocalDateInputValue(start),
    to: getLocalDateInputValue(last),
  }
}

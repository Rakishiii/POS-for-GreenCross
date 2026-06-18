const BUSINESS_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export function getLocalDateInputValue(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function parseShiftBusinessDay(rawDate: string | null) {
  const today = getLocalDateInputValue()
  const businessDate = rawDate && BUSINESS_DATE_PATTERN.test(rawDate) ? rawDate : today

  if (businessDate > today) {
    return {
      error: 'Future business dates cannot be selected for shift close.',
      today,
    }
  }

  const base = new Date(`${businessDate}T00:00:00`)
  const start = new Date(base.getFullYear(), base.getMonth(), base.getDate())
  const end = new Date(start)
  end.setDate(end.getDate() + 1)

  return {
    date: businessDate,
    today,
    start,
    end,
  }
}

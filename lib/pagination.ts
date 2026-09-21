export const DEFAULT_PAGE_SIZE = 30
export const MAX_PAGE_SIZE = 100

function parsePositiveInteger(value: string | null, fallback: number) {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

export function parsePagination(searchParams: URLSearchParams, defaultPageSize = DEFAULT_PAGE_SIZE) {
  const page = parsePositiveInteger(searchParams.get('page'), 1)
  const requestedLimit = parsePositiveInteger(searchParams.get('limit'), defaultPageSize)
  const limit = Math.min(requestedLimit, MAX_PAGE_SIZE)

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  }
}

export function buildPaginationMeta(total: number, page: number, limit: number) {
  const totalPages = Math.max(1, Math.ceil(total / limit))

  return {
    page: Math.min(page, totalPages),
    limit,
    total,
    totalPages,
  }
}

'use client'

type PaginationProps = {
  page: number
  totalPages: number
  total: number
  pageSize: number
  itemLabel: string
  disabled?: boolean
  onPageChange: (page: number) => void
}

export default function Pagination({
  page,
  totalPages,
  total,
  pageSize,
  itemLabel,
  disabled = false,
  onPageChange,
}: PaginationProps) {
  const firstItem = total === 0 ? 0 : (page - 1) * pageSize + 1
  const lastItem = Math.min(page * pageSize, total)

  return (
    <div className="mt-4 flex flex-col gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs font-medium text-slate-600">
        Showing {firstItem}-{lastItem} of {total} {itemLabel}
      </p>
      <div className="flex items-center justify-between gap-2 sm:justify-end">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={disabled || page <= 1}
          className="btn-secondary px-3 py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
        >
          Previous
        </button>
        <span className="min-w-[90px] text-center text-xs font-semibold text-slate-700">
          Page {page} of {totalPages}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={disabled || page >= totalPages}
          className="btn-secondary px-3 py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
        >
          Next
        </button>
      </div>
    </div>
  )
}

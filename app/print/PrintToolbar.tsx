'use client'

import { useRouter, useSearchParams } from 'next/navigation'

export type PrintToggle = { param: string; label: string }
export type PrintDateRange = { fromParam: string; toParam: string; from: string; to: string }

/** Screen-only controls above a print report. Options update the URL so the server re-renders the report. */
export default function PrintToolbar({
  toggles = [],
  dateRange,
}: {
  toggles?: PrintToggle[]
  dateRange?: PrintDateRange
}) {
  const router = useRouter()
  const searchParams = useSearchParams()

  const update = (changes: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString())
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') params.delete(key)
      else params.set(key, value)
    }
    router.replace(`?${params.toString()}`, { scroll: false })
  }

  const close = () => {
    window.close()
    // window.close() is ignored when the tab was not opened by the app.
    window.setTimeout(() => router.back(), 100)
  }

  return (
    <div className="no-print sticky top-0 z-10 mb-4 border-b border-slate-200 bg-white/95 px-4 py-3 shadow-sm">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3">
        <button type="button" onClick={() => window.print()} className="btn-primary">
          Print
        </button>
        <button type="button" onClick={close} className="btn-secondary">
          Close
        </button>

        {dateRange && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
            <label className="flex items-center gap-1">
              From
              <input
                type="date"
                value={dateRange.from}
                max={dateRange.to || undefined}
                onChange={(event) => update({ [dateRange.fromParam]: event.target.value })}
                className="input-field w-auto py-1.5"
              />
            </label>
            <label className="flex items-center gap-1">
              To
              <input
                type="date"
                value={dateRange.to}
                min={dateRange.from || undefined}
                onChange={(event) => update({ [dateRange.toParam]: event.target.value })}
                className="input-field w-auto py-1.5"
              />
            </label>
          </div>
        )}

        {toggles.map((toggle) => (
          <label key={toggle.param} className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={searchParams.get(toggle.param) === '1'}
              onChange={(event) => update({ [toggle.param]: event.target.checked ? '1' : null })}
              className="h-4 w-4 accent-emerald-600"
            />
            {toggle.label}
          </label>
        ))}

        <p className="ml-auto text-xs text-slate-500">Choose the paper size (A4, Letter, Long) in the print dialog.</p>
      </div>
    </div>
  )
}

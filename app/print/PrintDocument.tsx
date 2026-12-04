import { Suspense } from 'react'
import { STORE_LOGO, STORE_NAME } from '@/lib/store'
import { formatDateTime } from '@/lib/format'
import PrintToolbar, { type PrintDateRange, type PrintToggle } from './PrintToolbar'

export type PrintMeta = Array<[label: string, value: string]>

/** Standard layout for printed reports: store header, report details, then the content. */
export default function PrintDocument({
  title,
  meta = [],
  printedBy,
  toggles,
  dateRange,
  children,
}: {
  title: string
  meta?: PrintMeta
  printedBy: string
  toggles?: PrintToggle[]
  dateRange?: PrintDateRange
  children: React.ReactNode
}) {
  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <Suspense fallback={null}>
        <PrintToolbar toggles={toggles} dateRange={dateRange} />
      </Suspense>

      <article className="print-doc mx-auto mb-8 max-w-5xl bg-white p-6 shadow-sm print:m-0 print:max-w-none print:p-0 print:shadow-none">
        <header className="mb-4 flex items-start justify-between gap-4 border-b-2 border-slate-800 pb-3">
          <div className="flex items-center gap-3">
            <img src={STORE_LOGO} alt="" width={120} height={48} className="h-12 w-auto" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">{STORE_NAME}</p>
              <h1 className="text-xl font-bold text-slate-900">{title}</h1>
            </div>
          </div>
          <dl className="text-right text-xs text-slate-700">
            {meta.map(([label, value]) => (
              <div key={label}>
                <dt className="inline font-semibold">{label}: </dt>
                <dd className="inline">{value}</dd>
              </div>
            ))}
            <div>
              <dt className="inline font-semibold">Printed: </dt>
              <dd className="inline">{formatDateTime(new Date())}</dd>
            </div>
            <div>
              <dt className="inline font-semibold">By: </dt>
              <dd className="inline">{printedBy}</dd>
            </div>
          </dl>
        </header>

        {children}
      </article>
    </div>
  )
}

/** A row of labelled totals at the top of a report. */
export function PrintSummary({ items }: { items: Array<[label: string, value: string]> }) {
  return (
    <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 print:grid-cols-4">
      {items.map(([label, value]) => (
        <div key={label} className="rounded border border-slate-300 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
          <p className="text-sm font-bold text-slate-900">{value}</p>
        </div>
      ))}
    </div>
  )
}

export function PrintSection({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="mb-5">
      <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-slate-800">{title}</h2>
      {note && <p className="mb-2 text-xs text-slate-500">{note}</p>}
      {children}
    </section>
  )
}

export function PrintEmpty({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="py-4 text-center text-slate-500">
        {children}
      </td>
    </tr>
  )
}

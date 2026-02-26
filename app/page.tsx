import Link from 'next/link'

export default function Home() {
  return (
    <section className="mx-auto mt-6 max-w-3xl">
      <div className="card p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">
          Pharmacy POS
        </p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900 sm:text-3xl">
          GreenCross Pharmacy
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Sales, inventory, and audit tools in one compact workspace.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link
            href="/dashboard"
            className="btn-primary"
          >
            Open Dashboard
          </Link>
          <Link
            href="/pos"
            className="btn-success"
          >
            Start Sale
          </Link>
          <Link
            href="/medicines"
            className="btn-secondary"
          >
            Medicines
          </Link>
        </div>
      </div>
    </section>
  )
}

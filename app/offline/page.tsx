export default function OfflinePage() {
  return (
    <div className="mx-auto max-w-lg py-10">
      <div className="card border-emerald-200 bg-emerald-50/70 p-6 text-center">
        <p className="text-xs font-semibold text-emerald-700">
          Offline
        </p>
        <h1 className="mt-2">You are currently offline</h1>
        <p className="mt-2 text-sm text-slate-700">
          Last visited pages and cached stock data are still available. Any offline sales will sync
          automatically when the connection returns.
        </p>
      </div>
    </div>
  )
}

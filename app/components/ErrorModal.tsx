"use client"

import { Fragment } from 'react'

export default function ErrorModal({
  open,
  title = 'Error',
  message,
  onClose,
}: {
  open: boolean
  title?: string
  message: string | null
  onClose: () => void
}) {
  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />

      <div className="relative z-10 w-full max-w-md rounded-2xl bg-white p-6 shadow-lg">
        <div className="flex items-start justify-between">
          <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
          <button
            onClick={onClose}
            className="rounded-md bg-emerald-50 p-1 text-emerald-700 hover:bg-emerald-100"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="mt-4 text-sm text-slate-700">
          {message}
        </div>

        <div className="mt-6 flex justify-end">
          <button
            onClick={onClose}
            className="btn-primary px-4 py-2"
          >
            OK
          </button>
        </div>
      </div>
    </div>
  )
}

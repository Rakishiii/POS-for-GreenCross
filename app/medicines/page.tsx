'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { getStoredUser, type SessionUser } from '@/lib/session'

export default function MedicinesPage() {
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null)

  useEffect(() => {
    setCurrentUser(getStoredUser())
  }, [])

  const canManage = ['Pharmacist', 'Manager', 'Admin'].includes(currentUser?.role || '')

  // Add/Edit product and Add batch come back here with what was saved.
  const [savedMessage, setSavedMessage] = useState('')
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const saved = params.get('saved')
    if (saved) setSavedMessage(`Product saved: ${saved}.`)
    else if (params.get('batch') === 'added') setSavedMessage('Batch added. Stock is updated.')
  }, [])

  return (
    <div>
      {savedMessage && (
        <p role="status" className="mb-4 flex items-center justify-between gap-3 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900">
          {savedMessage}
          <button type="button" onClick={() => setSavedMessage('')} className="text-sm font-bold underline underline-offset-4">Dismiss</button>
        </p>
      )}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1>Products</h1>
        </div>
        {canManage ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link href="/medicines/add" className="btn-primary">
              Add product
            </Link>
            <Link href="/medicines/add-batch" className="btn-secondary">
              Add batch
            </Link>
          </div>
        ) : null}
      </div>

      {!canManage && (
        <div className="card mb-4 border-emerald-200/80 from-white p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold text-emerald-700">
            Read Only
          </p>
          <p className="mt-1 text-sm font-medium text-slate-700">
            Sign in as Pharmacist, Manager, or Admin to add products.
          </p>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <section className="card p-5">
          <h2>A product the store has never sold</h2>
          <p className="mt-1 text-slate-600">Use <strong>Add product</strong>. Enter its name, generic name, form and strength, then the first delivery's prices, quantity and expiry date.</p>
        </section>
        <section className="card p-5">
          <h2>A new delivery of something you already sell</h2>
          <p className="mt-1 text-slate-600">Use <strong>Add batch</strong>. Each delivery keeps its own expiry date and prices, and the earliest-expiring stock is sold first.</p>
        </section>
      </div>
      <p className="mt-4 text-sm text-slate-500">To look up stock and prices, use Inventory.</p>
    </div>
  )
}

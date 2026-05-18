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

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Medicines</h1>
          <p className="mt-1 text-sm text-slate-600">Add and manage medicine inventory</p>
        </div>
        {canManage ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link href="/medicines/add" className="btn-primary">
              + Add Medicine
            </Link>
            <Link href="/medicines/add-batch" className="btn btn-secondary">
              + Add Batch
            </Link>
          </div>
        ) : null}
      </div>

      {!canManage && (
        <div className="card mb-4 border-emerald-200/80 bg-gradient-to-r from-white to-emerald-50/80 p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700">
            Read Only
          </p>
          <p className="mt-1 text-sm font-medium text-slate-700">
            Sign in as Pharmacist, Manager, or Admin to add medicines.
          </p>
        </div>
      )}

      <div className="card p-4">
        <h2 className="mb-3 font-semibold text-slate-900">Quick Tips</h2>
        <ul className="space-y-2 text-sm text-slate-700">
          <li>• Use <strong>Inventory</strong> tab to search and check stock levels</li>
          <li>• Click <strong>Add Medicine</strong> to add new products to the system</li>
          <li>• Click <strong>Add Batch</strong> when new stock arrives from a supplier. It updates stock, expiry, and live prices for the existing medicine.</li>
          <li>• Select from dropdowns (Category, Form, Strength) for consistency</li>
          <li>• Use "Other" option for uncommon values</li>
          <li>• All fields marked with * are required</li>
        </ul>
      </div>
    </div>
  )
}

'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import MedicinesSearch from './MedicinesSearch'

type Medicine = {
  id: number
  medicine_name: string
  generic_name: string
  dosage_form: string
  strength: string
  selling_price: number
  quantity_in_stock: number
  expiry_date: Date
  reorder_level: number
  requires_prescription: boolean
}

export default function MedicinesPage() {
  const [medicines, setMedicines] = useState<Medicine[]>([])
  const [loading, setLoading] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  const [adminPassword, setAdminPassword] = useState('')

  useEffect(() => {
    fetchMedicines()
  }, [])

  async function fetchMedicines() {
    try {
      const response = await fetch('/api/medicines')
      const data = await response.json()
      setMedicines(data)
    } catch (error) {
      console.error('Error fetching medicines:', error)
    } finally {
      setLoading(false)
    }
  }

  function handleAdminLogin() {
    if (!adminPassword) {
      alert('Enter pharmacist password')
      return
    }
    if (adminPassword !== 'pharmacist123') {
      alert('Wrong password')
      setAdminPassword('')
      return
    }
    setIsAdmin(true)
    setAdminPassword('')
  }

  function handleAdminLogout() {
    setIsAdmin(false)
  }

  if (loading) return <div className="py-8 text-center text-sm text-slate-500">Loading medicines...</div>

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Medicines</h1>
          <p className="mt-1 text-sm text-slate-600">Inventory list and stock status</p>
        </div>
        {isAdmin && (
          <Link href="/medicines/add" className="btn-primary">
            Add Medicine
          </Link>
        )}
      </div>

      {!isAdmin ? (
        <div className="card mb-4 border-emerald-200/80 bg-gradient-to-r from-white to-emerald-50/80 p-3.5 sm:p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700">
                Restricted Actions
              </p>
              <p className="mt-1 text-sm font-medium text-slate-700">
                Pharmacist access is required for edit and delete actions.
              </p>
            </div>

            <div className="flex w-full max-w-md gap-2">
              <input
                type="password"
                placeholder="Pharmacist password"
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAdminLogin()}
                className="input-field flex-1 bg-white/95"
              />
              <button onClick={handleAdminLogin} className="btn-primary min-w-[88px]">
                Login
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="card mb-4 flex items-center justify-between border-emerald-200 bg-emerald-50/60 p-3">
          <p className="text-sm font-semibold text-emerald-900">Pharmacist mode enabled</p>
          <button onClick={handleAdminLogout} className="btn-danger">
            Logout
          </button>
        </div>
      )}

      <MedicinesSearch medicines={medicines} isAdmin={isAdmin} onUpdate={fetchMedicines} />
    </div>
  )
}

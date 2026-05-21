'use client'

import { useEffect, useState } from 'react'
import { getStoredUser, type SessionUser } from '@/lib/session'
import MedicinesSearch from '../medicines/MedicinesSearch'

type Medicine = {
  id: number
  medicine_name: string
  generic_name: string | null
  dosage_form: string
  strength: string
  category: string
  classification: string
  product_type: string
  cost_price: number
  selling_price: number
  quantity_in_stock: number
  expiry_date: Date
  reorder_level: number
  requires_prescription: boolean
  supplier_id: number | null
  supplier?: {
    supplier_name: string
  } | null
}

export default function InventoryPage() {
  const [medicines, setMedicines] = useState<Medicine[]>([])
  const [loading, setLoading] = useState(true)
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null)

  useEffect(() => {
    setCurrentUser(getStoredUser())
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

  const canManage = ['Pharmacist', 'Manager', 'Admin'].includes(currentUser?.role || '')

  if (loading) return <div className="py-8 text-center text-sm text-slate-500">Loading inventory...</div>

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Inventory</h1>
          <p className="mt-1 text-sm text-slate-600">Stock levels and availability</p>
        </div>
      </div>

      {!canManage && (
        <div className="card mb-4 border-emerald-200/80 bg-gradient-to-r from-white to-emerald-50/80 p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700">
            Read Only
          </p>
          <p className="mt-1 text-sm font-medium text-slate-700">
            Sign in as Pharmacist, Manager, or Admin to edit or delete medicines.
          </p>
        </div>
      )}

      <MedicinesSearch medicines={medicines} isAdmin={canManage} onUpdate={fetchMedicines} />
    </div>
  )
}

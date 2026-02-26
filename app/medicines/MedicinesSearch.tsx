'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import DeleteButton from './DeleteButton'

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

export default function MedicinesSearch({
  medicines,
  isAdmin,
  onUpdate,
}: {
  medicines: Medicine[]
  isAdmin: boolean
  onUpdate: () => void
}) {
  const [searchQuery, setSearchQuery] = useState('')
  const now = new Date()

  const filteredMedicines = useMemo(() => {
    if (!searchQuery.trim()) {
      return medicines
    }

    const lowerQuery = searchQuery.toLowerCase()
    return medicines.filter(
      (med) =>
        med.medicine_name.toLowerCase().includes(lowerQuery) ||
        med.generic_name.toLowerCase().includes(lowerQuery)
    )
  }, [searchQuery, medicines])

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value)

  return (
    <div>
      <div className="mb-3">
        <input
          type="text"
          placeholder="Search medicine or generic name"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="input-field"
        />
        {searchQuery && (
          <p className="mt-2 text-xs text-slate-500">
            {filteredMedicines.length} result{filteredMedicines.length !== 1 ? 's' : ''}
          </p>
        )}
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Medicine
                </th>
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Generic
                </th>
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Form
                </th>
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Strength
                </th>
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Price
                </th>
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Stock
                </th>
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Expiry
                </th>
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Status
                </th>
                {isAdmin && (
                  <th className="px-3 py-2 text-center text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {filteredMedicines.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 9 : 8} className="px-3 py-8 text-center text-sm text-slate-500">
                    {searchQuery ? 'No medicines match your search.' : 'No medicines available.'}
                  </td>
                </tr>
              ) : (
                filteredMedicines.map((medicine) => {
                  const isExpired = new Date(medicine.expiry_date) < now
                  const isLowStock = medicine.quantity_in_stock <= medicine.reorder_level

                  return (
                    <tr key={medicine.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 text-sm font-medium text-slate-900">
                        {medicine.medicine_name}
                      </td>
                      <td className="px-3 py-2 text-sm text-slate-600">{medicine.generic_name}</td>
                      <td className="px-3 py-2 text-sm text-slate-600">{medicine.dosage_form}</td>
                      <td className="px-3 py-2 text-sm text-slate-600">{medicine.strength}</td>
                      <td className="px-3 py-2 text-sm font-semibold text-emerald-700">
                        {formatCurrency(medicine.selling_price)}
                      </td>
                      <td className="px-3 py-2">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                          {medicine.quantity_in_stock}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-sm text-slate-700">
                        {new Date(medicine.expiry_date).toLocaleDateString('en-US', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1">
                          {isExpired && (
                            <span className="badge-status bg-red-100 text-red-700">Expired</span>
                          )}
                          {isLowStock && !isExpired && (
                            <span className="badge-status bg-amber-100 text-amber-700">Low stock</span>
                          )}
                          {medicine.requires_prescription && (
                            <span className="badge-status bg-emerald-100 text-emerald-700">Rx</span>
                          )}
                          {!isExpired && !isLowStock && !medicine.requires_prescription && (
                            <span className="badge-status bg-green-100 text-green-700">OK</span>
                          )}
                        </div>
                      </td>
                      {isAdmin && (
                        <td className="px-3 py-2">
                          <div className="flex items-center justify-center gap-2">
                            <Link
                              href={`/medicines/edit/${medicine.id}`}
                              className="rounded-md px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                            >
                              Edit
                            </Link>
                            <DeleteButton id={medicine.id} onDelete={onUpdate} />
                          </div>
                        </td>
                      )}
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

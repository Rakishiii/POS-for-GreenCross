'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { buildActorHeaders } from '@/lib/client-auth'
import { getStoredUser } from '@/lib/session'
import BatchEditModal from '@/app/components/BatchEditModal'
import { getPriceByMode, usePriceMode } from '@/lib/pricing'
import ConfirmModal from '@/app/components/ConfirmModal'

type SupplierMedicine = {
  id: number
  medicine_name: string
  generic_name: string | null
  generic_names?: string[]
  product_type: string
  category: string
  classification: string
  cost_price: number
  wholesaler_price?: number | null
  reseller_price?: number | null
  selling_price: number
  quantity_in_stock: number
  expiry_date: string
  batch_count?: number
  total_quantity_received?: number
  total_quantity_remaining?: number
  nearest_expiry_date?: string
}

type SupplierBatch = {
  id: number
  batch_number: string
  expiry_date: string
  cost_price: number
  wholesaler_price?: number | null
  reseller_price?: number | null
  selling_price: number
  quantity_received: number
  quantity_remaining: number
  notes: string | null
  medicine: SupplierMedicine
}

type Supplier = {
  id: number
  supplier_name: string
  contact_number: string | null
  email: string | null
  address: string | null
  notes: string | null
  medicines: SupplierMedicine[]
  batches: SupplierBatch[]
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value)
}

function getGenericDisplay(medicine: SupplierMedicine) {
  if (Array.isArray(medicine.generic_names) && medicine.generic_names.length > 0) {
    return medicine.generic_names.join(', ')
  }
  return medicine.generic_name || 'N/A'
}

export default function SuppliersPage() {
  const router = useRouter()
  const [currentUser, setCurrentUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [search, setSearch] = useState('')
  const [editingBatch, setEditingBatch] = useState<SupplierBatch | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [deletingBatch, setDeletingBatch] = useState<SupplierBatch | null>(null)
  const [deletingSupplier, setDeletingSupplier] = useState<Supplier | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [supplierDeleteLoading, setSupplierDeleteLoading] = useState(false)

  const loadSuppliers = useCallback(async (showLoading = false) => {
    try {
      if (showLoading) setLoading(true)
      setError('')

      const response = await fetch('/api/suppliers/overview')
      if (!response.ok) throw new Error('Failed to fetch supplier overview')

      const supplierData = await response.json()
      setSuppliers(supplierData)
    } catch (err: any) {
      setError(err.message)
    } finally {
      if (showLoading) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const user = getStoredUser()
    setCurrentUser(user)

    if (!user || user.role !== 'Admin') {
      setLoading(false)
      router.push('/dashboard')
      return
    }

    void loadSuppliers(true)
  }, [loadSuppliers, router])
  const [priceMode] = usePriceMode()

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return suppliers

    return suppliers.filter((supplier) => {
      const matchesSupplier =
        supplier.supplier_name.toLowerCase().includes(q) ||
        (supplier.contact_number ?? '').toLowerCase().includes(q) ||
        (supplier.email ?? '').toLowerCase().includes(q) ||
        (supplier.address ?? '').toLowerCase().includes(q)

      const matchesMedicine = supplier.medicines.some((medicine) => {
        const genericMatches = getGenericDisplay(medicine).toLowerCase().includes(q)
        return (
          medicine.medicine_name.toLowerCase().includes(q) ||
          genericMatches ||
          medicine.category.toLowerCase().includes(q) ||
          medicine.classification.toLowerCase().includes(q)
        )
      })

      const matchesBatch = supplier.batches.some((batch) => {
        return (
          batch.batch_number.toLowerCase().includes(q) ||
          batch.medicine.medicine_name.toLowerCase().includes(q) ||
          getGenericDisplay(batch.medicine).toLowerCase().includes(q)
        )
      })

      return matchesSupplier || matchesMedicine || matchesBatch
    })
  }, [search, suppliers])

  const openEditModal = (batch: SupplierBatch) => {
    setEditingBatch(batch)
    setModalOpen(true)
  }

  const handleModalSaved = async () => {
    await loadSuppliers()
  }

  const handleModalDeleted = async () => {
    await loadSuppliers()
  }

  const confirmDeleteBatch = async () => {
    if (!deletingBatch) return

    setDeleteLoading(true)
    try {
      const res = await fetch(`/api/batches/${deletingBatch.id}`, {
        method: 'DELETE',
        headers: buildActorHeaders(),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to delete batch')
      }

      setDeletingBatch(null)
      await loadSuppliers()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setDeleteLoading(false)
    }
  }

  const confirmDeleteSupplier = async () => {
    if (!deletingSupplier) return

    setSupplierDeleteLoading(true)
    try {
      const res = await fetch(`/api/suppliers/${deletingSupplier.id}`, {
        method: 'DELETE',
        headers: buildActorHeaders(),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to delete supplier')
      }

      setDeletingSupplier(null)
      await loadSuppliers()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSupplierDeleteLoading(false)
    }
  }

  if (loading) {
    return <div className="py-8 text-center text-sm text-slate-500">Loading suppliers...</div>
  }

  if (!currentUser || currentUser.role !== 'Admin') {
    return null
  }

  return (
    <div className="min-w-0 overflow-hidden">
      <div className="mb-4 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-slate-900">Suppliers</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">See products each supplier has delivered, based on received batches.</p>
        </div>
        <div className="w-full sm:w-80">
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Search</label>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Supplier, medicine, batch..."
            className="input-field"
          />
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="space-y-4">
        {filteredSuppliers.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
            No suppliers found.
          </div>
        ) : (
          filteredSuppliers.map((supplier) => {
            const totalMedicines = supplier.medicines.length
            const totalBatches = supplier.batches.length

            return (
              <section key={supplier.id} className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <h2 className="break-words text-xl font-semibold text-slate-900">{supplier.supplier_name}</h2>
                    <div className="mt-1 flex flex-wrap gap-2 text-sm text-slate-600">
                      {supplier.contact_number && <span className="break-all">{supplier.contact_number}</span>}
                      {supplier.email && <span className="break-all">{supplier.email}</span>}
                    </div>
                    {supplier.address && <p className="mt-1 break-words text-sm text-slate-600">{supplier.address}</p>}
                    {supplier.notes && <p className="mt-1 break-words text-xs text-slate-500">{supplier.notes}</p>}
                  </div>

                  <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                    <div className="flex flex-wrap gap-2 text-xs font-semibold sm:justify-end">
                      <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-700">{totalMedicines} product(s)</span>
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">{totalBatches} active batch(es)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeletingSupplier(supplier)}
                      className="btn-danger px-3 py-1.5 text-xs"
                    >
                      Delete supplier
                    </button>
                  </div>
                </div>

                <div className="mt-5 grid min-w-0 gap-4 xl:grid-cols-2">
                  <div className="min-w-0 rounded-xl border border-slate-200 p-3">
                    <h3 className="text-sm font-semibold text-slate-900">Products linked to this supplier</h3>
                    {supplier.medicines.length === 0 ? (
                      <p className="mt-3 text-sm text-slate-500">No products are linked to this supplier yet. Add a medicine or batch with this supplier to show products here automatically.</p>
                    ) : (
                      <div className="mt-3">
                        <div className="space-y-2 md:hidden">
                          {supplier.medicines.map((medicine) => (
                            <div key={medicine.id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                              <p className="break-words text-sm font-semibold text-slate-900">{medicine.medicine_name}</p>
                              <p className="mt-1 break-words text-xs text-slate-500">{getGenericDisplay(medicine)}</p>
                              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                                <span className="rounded-lg bg-white px-2 py-1 text-slate-600">
                                  Batches: <strong className="text-slate-900">{medicine.batch_count ?? 0}</strong>
                                </span>
                                <span className="rounded-lg bg-white px-2 py-1 text-slate-600">
                                  Received: <strong className="text-slate-900">{medicine.total_quantity_received ?? 0}</strong>
                                </span>
                                <span className="rounded-lg bg-white px-2 py-1 text-slate-600">
                                  Remaining: <strong className="text-slate-900">{medicine.total_quantity_remaining ?? 0}</strong>
                                </span>
                                <span className="rounded-lg bg-white px-2 py-1 text-slate-600">
                                  Expiry: <strong className="text-slate-900">{medicine.nearest_expiry_date ? formatDate(medicine.nearest_expiry_date) : 'N/A'}</strong>
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="hidden overflow-x-auto rounded-lg border border-slate-200 md:block">
                          <table className="w-full min-w-[980px] text-left text-sm">
                            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                              <tr>
                                <th className="px-3 py-2">Product</th>
                                <th className="px-3 py-2">Generic</th>
                                <th className="px-3 py-2">Batches</th>
                                <th className="px-3 py-2">Received</th>
                                <th className="px-3 py-2">Remaining</th>
                                <th className="px-3 py-2">Prices</th>
                                <th className="px-3 py-2">Nearest expiry</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 bg-white">
                              {supplier.medicines.map((medicine) => (
                                <tr key={medicine.id}>
                                  <td className="px-3 py-2 font-medium text-slate-900">{medicine.medicine_name}</td>
                                  <td className="px-3 py-2 text-slate-600">{getGenericDisplay(medicine)}</td>
                                  <td className="px-3 py-2 text-slate-700">{medicine.batch_count ?? 0}</td>
                                  <td className="px-3 py-2 text-slate-700">{medicine.total_quantity_received ?? 0}</td>
                                  <td className="px-3 py-2 text-slate-700">{medicine.total_quantity_remaining ?? 0}</td>
                                  <td className="px-3 py-2 text-slate-700">
                                    <div className="flex items-center gap-3 text-xs">
                                      <span className="whitespace-nowrap">SRP: <strong className="text-slate-900">{formatCurrency(medicine.selling_price)}</strong></span>
                                      <span className="whitespace-nowrap">Reseller: <strong className="text-slate-900">{formatCurrency(medicine.reseller_price ?? medicine.selling_price)}</strong></span>
                                      <span className="whitespace-nowrap">Wholesaler: <strong className="text-slate-900">{formatCurrency(medicine.wholesaler_price ?? medicine.selling_price)}</strong></span>
                                    </div>
                                  </td>
                                  <td className="px-3 py-2 text-slate-600">
                                    {medicine.nearest_expiry_date ? formatDate(medicine.nearest_expiry_date) : 'N/A'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 rounded-xl border border-slate-200 p-3">
                    <h3 className="text-sm font-semibold text-slate-900">Active batches received</h3>
                    {supplier.batches.length === 0 ? (
                      <p className="mt-3 text-sm text-slate-500">No active batches received from this supplier yet.</p>
                    ) : (
                      <div className="mt-3 space-y-3">
                        {supplier.batches.map((batch) => (
                          <div key={batch.id} className="min-w-0 rounded-lg border border-slate-200 p-3">
                            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                              <div className="min-w-0">
                                <p className="break-words text-sm font-semibold text-slate-900">{batch.medicine.medicine_name}</p>
                                <p className="break-all text-xs text-slate-500">Batch #{batch.batch_number}</p>
                              </div>
                              <div className="text-left text-xs text-slate-500 sm:text-right">
                                <p>Expiry: {formatDate(batch.expiry_date)}</p>
                                <p>Qty: {batch.quantity_remaining}/{batch.quantity_received}</p>
                              </div>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-2 text-xs">
                              <span className="rounded-full bg-slate-100 px-2 py-1 text-slate-700">
                                Cost/pc: {formatCurrency(batch.cost_price)}
                              </span>
                              <span className="rounded-full bg-emerald-100 px-2 py-1 text-emerald-700">
                                Sell/pc: {formatCurrency(batch.selling_price)}
                              </span>
                              <span className="rounded-full bg-blue-50 px-2 py-1 text-blue-700">
                                Reseller/pc: {formatCurrency(batch.reseller_price ?? batch.selling_price)}
                              </span>
                              <span className="rounded-full bg-indigo-50 px-2 py-1 text-indigo-700">
                                Wholesaler/pc: {formatCurrency(batch.wholesaler_price ?? batch.selling_price)}
                              </span>
                              <span className="rounded-full bg-blue-100 px-2 py-1 text-blue-700">
                                {batch.medicine.product_type}
                              </span>
                            </div>
                            {batch.notes && <p className="mt-2 text-xs text-slate-500">{batch.notes}</p>}
                            <div className="mt-3 grid grid-cols-2 gap-2 sm:flex">
                              <button
                                type="button"
                                onClick={() => openEditModal(batch)}
                                className="btn-primary w-full px-3 py-1.5 text-xs sm:w-auto"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingBatch(batch)}
                                className="btn-danger w-full px-3 py-1.5 text-xs sm:w-auto"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )
          })
        )}
      </div>
      <BatchEditModal
        open={modalOpen}
        batch={editingBatch}
        onClose={() => { setModalOpen(false); setEditingBatch(null) }}
        onSaved={handleModalSaved}
        onDeleted={handleModalDeleted}
      />
      <ConfirmModal
        open={!!deletingBatch}
        title="Delete Batch"
        message={
          deletingBatch
            ? `Delete batch ${deletingBatch.batch_number}? This removes it from active stock and recalculates ${deletingBatch.medicine.medicine_name} stock.`
            : ''
        }
        confirmLabel="Delete batch"
        cancelLabel="Keep batch"
        tone="danger"
        loading={deleteLoading}
        onConfirm={confirmDeleteBatch}
        onClose={() => {
          if (!deleteLoading) setDeletingBatch(null)
        }}
      />
      <ConfirmModal
        open={!!deletingSupplier}
        title="Delete Supplier"
        message={
          deletingSupplier
            ? `Delete ${deletingSupplier.supplier_name}? Medicines and batches will stay, but they will no longer be connected to this supplier.`
            : ''
        }
        confirmLabel="Delete supplier"
        cancelLabel="Keep supplier"
        tone="danger"
        loading={supplierDeleteLoading}
        onConfirm={confirmDeleteSupplier}
        onClose={() => {
          if (!supplierDeleteLoading) setDeletingSupplier(null)
        }}
      />
    </div>
  )
}

'use client'

import { Fragment, useMemo, useState } from 'react'
import { getPriceByMode, usePriceMode } from '@/lib/pricing'
import Link from 'next/link'
import DeleteButton from './DeleteButton'
import Pagination from '@/app/components/Pagination'
import { PRODUCT_TYPES } from '@/lib/product-types'

export type MedicineFilters = {
  searchQuery: string
  productTypeFilter: string
  classificationFilter: string
  categoryFilter: string
}

type PaginationState = {
  page: number
  limit: number
  total: number
  totalPages: number
}

type Batch = {
  id: number
  batch_number: string
  expiry_date: string | Date
  supplier_id: number | null
  cost_price: number
  selling_price: number
  quantity_received: number
  quantity_remaining: number
  date_received: string | Date
  notes: string | null
  supplier?: {
    supplier_name: string
  } | null
}

type Medicine = {
  id: number
  medicine_name: string
  generic_name: string | null
  generic_names?: string[] | string | null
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
  batches?: Batch[]
}

export default function MedicinesSearch({
  medicines,
  isAdmin,
  onUpdate,
  filters,
  onFiltersChange,
  pagination,
  categories: suppliedCategories,
  onPageChange,
}: {
  medicines: Medicine[]
  isAdmin: boolean
  onUpdate: () => void
  filters?: MedicineFilters
  onFiltersChange?: (filters: MedicineFilters) => void
  pagination?: PaginationState
  categories?: string[]
  onPageChange?: (page: number) => void
}) {
  const [localFilters, setLocalFilters] = useState<MedicineFilters>({
    searchQuery: '',
    productTypeFilter: 'All',
    classificationFilter: 'All',
    categoryFilter: 'All',
  })
  const [expandedMedicineId, setExpandedMedicineId] = useState<number | null>(null)
  const now = new Date()
  const activeFilters = filters ?? localFilters
  const {
    searchQuery,
    productTypeFilter,
    classificationFilter,
    categoryFilter,
  } = activeFilters
  const serverFiltered = Boolean(filters && onFiltersChange && pagination && onPageChange)

  const categories = useMemo(
    () => suppliedCategories ?? Array.from(new Set(medicines.map((medicine) => medicine.category))).sort(),
    [medicines, suppliedCategories]
  )

  const updateFilters = (updates: Partial<MedicineFilters>) => {
    const nextFilters = { ...activeFilters, ...updates }
    if (onFiltersChange) {
      onFiltersChange(nextFilters)
    } else {
      setLocalFilters(nextFilters)
    }
  }

  const getGenericDisplay = (medicine: Medicine) => {
    if (Array.isArray(medicine.generic_names)) {
      return medicine.generic_names.filter(Boolean).join(', ')
    }
    if (typeof medicine.generic_names === 'string' && medicine.generic_names.trim()) {
      try {
        const parsed = JSON.parse(medicine.generic_names)
        if (Array.isArray(parsed)) return parsed.filter(Boolean).join(', ')
      } catch {
        return medicine.generic_names
      }
    }
    return medicine.generic_name || ''
  }

  const filteredMedicines = useMemo(() => {
    if (serverFiltered) return medicines

    const lowerQuery = searchQuery.toLowerCase()
    return medicines.filter((med) => {
      const matchesSearch =
        !searchQuery.trim() ||
        med.medicine_name.toLowerCase().includes(lowerQuery) ||
        (med.generic_name && med.generic_name.toLowerCase().includes(lowerQuery)) ||
        (Array.isArray(med.generic_names)
          ? med.generic_names.some((value) => value.toLowerCase().includes(lowerQuery))
          : typeof med.generic_names === 'string' && med.generic_names.trim()
            ? med.generic_names.toLowerCase().includes(lowerQuery)
            : false) ||
        med.category.toLowerCase().includes(lowerQuery) ||
        med.product_type.toLowerCase().includes(lowerQuery)

      const matchesProductType =
        productTypeFilter === 'All' || med.product_type === productTypeFilter

      const matchesClassification =
        classificationFilter === 'All' || med.classification === classificationFilter

      const matchesCategory = categoryFilter === 'All' || med.category === categoryFilter

      return matchesSearch && matchesProductType && matchesClassification && matchesCategory
    })
  }, [searchQuery, medicines, productTypeFilter, classificationFilter, categoryFilter, serverFiltered])

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value)

  const [priceMode] = usePriceMode()

  const formatDate = (value?: string | Date | null) => {
    if (!value) return 'N/A'

    return new Date(value).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  }

  const formatStrength = (value?: string | null) => {
    const trimmed = value?.trim()
    return trimmed && trimmed !== 'N/A' ? trimmed : 'N/A'
  }

  const getActiveBatches = (medicine: Medicine) =>
    [...(medicine.batches ?? [])].sort(
      (a, b) => new Date(a.expiry_date).getTime() - new Date(b.expiry_date).getTime()
    )

  const getNearestExpiry = (medicine: Medicine) => getActiveBatches(medicine)[0]?.expiry_date ?? medicine.expiry_date

  const toggleExpanded = (medicineId: number) => {
    setExpandedMedicineId((current) => (current === medicineId ? null : medicineId))
  }

  return (
    <div>
      <div className="mb-4 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Search
            </label>
            <input
              type="text"
              placeholder="Search medicine, generic, category..."
              value={searchQuery}
              onChange={(e) => updateFilters({ searchQuery: e.target.value })}
              className="input-field"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Product Type
            </label>
            <select
              value={productTypeFilter}
              onChange={(e) => updateFilters({
                productTypeFilter: e.target.value,
                classificationFilter: 'All',
                categoryFilter: 'All',
              })}
              className="input-field"
            >
              <option value="All">All types</option>
              {PRODUCT_TYPES.map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Classification
            </label>
            <select
              value={classificationFilter}
              onChange={(e) => updateFilters({ classificationFilter: e.target.value })}
              className="input-field"
            >
              <option value="All">All classifications</option>
              <option value="Generic">Generic</option>
              <option value="Branded">Branded</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Category / Illness
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => updateFilters({ categoryFilter: e.target.value })}
              className="input-field"
            >
              <option value="All">All categories</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">
            {pagination?.total ?? filteredMedicines.length} result{(pagination?.total ?? filteredMedicines.length) !== 1 ? 's' : ''}
          </p>
          <button
            type="button"
            onClick={() => {
              updateFilters({
                searchQuery: '',
                productTypeFilter: 'All',
                classificationFilter: 'All',
                categoryFilter: 'All',
              })
            }}
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
          >
            Clear filters
          </button>
        </div>
      </div>

      <div className="card overflow-hidden">
        {/* Desktop: Table View */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Brand
                </th>
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Type
                </th>
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Category
                </th>
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Class
                </th>
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Form
                </th>
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Strength / Size
                </th>
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Price
                </th>
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Stock
                </th>
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Nearest Expiry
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
                  <td colSpan={isAdmin ? 11 : 10} className="px-3 py-8 text-center text-sm text-slate-500">
                    {searchQuery ? 'No items match your search.' : 'No items available.'}
                  </td>
                </tr>
              ) : (
                filteredMedicines.map((medicine) => {
                  const batches = getActiveBatches(medicine)
                  const nearestExpiry = getNearestExpiry(medicine)
                  const isExpanded = expandedMedicineId === medicine.id
                  const isExpired = new Date(nearestExpiry) < now
                  const isLowStock = medicine.quantity_in_stock <= medicine.reorder_level

                  return (
                    <Fragment key={medicine.id}>
                      <tr className="hover:bg-slate-50">
                        <td className="px-3 py-2 text-sm font-medium text-slate-900">
                          <button
                            type="button"
                            onClick={() => toggleExpanded(medicine.id)}
                            className="flex items-center gap-2 text-left font-semibold text-slate-900 hover:text-emerald-700"
                            aria-expanded={isExpanded}
                          >
                            <span className="text-xs text-emerald-700">{isExpanded ? 'v' : '>'}</span>
                            <span>{medicine.medicine_name}</span>
                          </button>
                          {getGenericDisplay(medicine) && (
                            <p className="mt-0.5 text-xs font-normal text-slate-500">{getGenericDisplay(medicine)}</p>
                          )}
                          {medicine.supplier?.supplier_name && (
                            <p className="mt-0.5 text-xs font-normal text-slate-500">
                              Supplier: <span className="font-medium text-slate-700">{medicine.supplier.supplier_name}</span>
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2 text-sm">
                          <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
                            medicine.product_type === 'Medicine'
                              ? 'bg-green-100 text-green-700'
                              : 'bg-purple-100 text-purple-700'
                          }`}>
                            {medicine.product_type}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-sm text-slate-600">
                          {medicine.product_type === 'Medicine' ? medicine.category : '-'}
                        </td>
                        <td className="px-3 py-2 text-sm">
                          {medicine.product_type === 'Medicine' ? (
                            <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
                              medicine.classification === 'Generic'
                                ? 'bg-blue-100 text-blue-700'
                                : 'bg-purple-100 text-purple-700'
                            }`}>
                              {medicine.classification}
                            </span>
                          ) : '-'}
                        </td>
                        <td className="px-3 py-2 text-sm text-slate-600">
                          {medicine.product_type === 'Medicine' ? medicine.dosage_form : '-'}
                        </td>
                        <td className="px-3 py-2 text-sm text-slate-600">
                          {formatStrength(medicine.strength)}
                        </td>
                        <td className="px-3 py-2 text-sm">
                          <div className="flex flex-col gap-0.5">
                            <span className="font-semibold text-emerald-700">
                              {formatCurrency(getPriceByMode(medicine as any, priceMode))}
                            </span>
                            <span className="text-[11px] font-medium text-slate-500">
                              Cost: <span className="text-slate-700">{formatCurrency(medicine.cost_price)}</span>
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                            {medicine.quantity_in_stock}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-sm text-slate-700">
                          {formatDate(nearestExpiry)}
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
                                className="btn-primary px-2 py-1 text-xs"
                              >
                                Edit
                              </Link>
                              <DeleteButton id={medicine.id} medicineName={medicine.medicine_name} onDelete={onUpdate} />
                            </div>
                          </td>
                        )}
                      </tr>
                      {isExpanded && (
                        <tr>
                          <td colSpan={isAdmin ? 11 : 10} className="bg-emerald-50/40 px-3 py-3">
                            <div className="rounded-xl border border-emerald-100 bg-white p-3">
                              <div className="mb-2 flex items-center justify-between gap-2">
                                <p className="text-sm font-semibold text-slate-900">Active batches</p>
                                <p className="text-xs text-slate-500">{batches.length} batch{batches.length !== 1 ? 'es' : ''}</p>
                              </div>

                              {batches.length === 0 ? (
                                <p className="text-sm text-slate-500">No active batches for this medicine.</p>
                              ) : (
                                <div className="overflow-x-auto">
                                  <table className="w-full min-w-[760px] text-left text-xs">
                                    <thead className="border-b border-slate-200 text-slate-500">
                                      <tr>
                                        <th className="px-2 py-2 font-semibold uppercase tracking-wide">Batch</th>
                                        <th className="px-2 py-2 font-semibold uppercase tracking-wide">Supplier</th>
                                        <th className="px-2 py-2 font-semibold uppercase tracking-wide">Expiry</th>
                                        <th className="px-2 py-2 font-semibold uppercase tracking-wide">Remaining</th>
                                        <th className="px-2 py-2 font-semibold uppercase tracking-wide">Received</th>
                                        <th className="px-2 py-2 font-semibold uppercase tracking-wide">Cost</th>
                                        <th className="px-2 py-2 font-semibold uppercase tracking-wide">Sell</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {batches.map((batch) => (
                                        <tr key={batch.id}>
                                          <td className="px-2 py-2 font-medium text-slate-900">#{batch.batch_number}</td>
                                          <td className="px-2 py-2 text-slate-600">{batch.supplier?.supplier_name ?? 'No supplier'}</td>
                                          <td className="px-2 py-2 text-slate-600">{formatDate(batch.expiry_date)}</td>
                                          <td className="px-2 py-2 font-semibold text-slate-900">{batch.quantity_remaining}</td>
                                          <td className="px-2 py-2 text-slate-600">{batch.quantity_received}</td>
                                          <td className="px-2 py-2 text-slate-600">{formatCurrency(batch.cost_price)}</td>
                                          <td className="px-2 py-2 font-semibold text-emerald-700">{formatCurrency(getPriceByMode(batch as any, priceMode))}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile: Card View */}
        <div className="space-y-2 md:hidden">
          {filteredMedicines.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-500">
              {searchQuery ? 'No items match your search.' : 'No items available.'}
            </div>
          ) : (
            filteredMedicines.map((medicine) => {
              const batches = getActiveBatches(medicine)
              const nearestExpiry = getNearestExpiry(medicine)
              const isExpanded = expandedMedicineId === medicine.id
              const isExpired = new Date(nearestExpiry) < now
              const isLowStock = medicine.quantity_in_stock <= medicine.reorder_level

              return (
                <div key={medicine.id} className="border-b border-slate-200 px-3 py-3 last:border-b-0">
                  <button
                    type="button"
                    onClick={() => toggleExpanded(medicine.id)}
                    className="mb-2 flex w-full items-start justify-between gap-2 text-left"
                    aria-expanded={isExpanded}
                  >
                    <span>
                      <span className="block text-sm font-semibold text-slate-900">{medicine.medicine_name}</span>
                      {getGenericDisplay(medicine) && <span className="block text-xs text-slate-500">{getGenericDisplay(medicine)}</span>}
                      {medicine.supplier?.supplier_name && (
                        <span className="block text-xs text-slate-500">Supplier: {medicine.supplier.supplier_name}</span>
                      )}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700">
                      {isExpanded ? 'Hide' : 'Batches'}
                    </span>
                  </button>

                  <div className="mb-2 flex flex-wrap gap-1">
                    <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
                      medicine.product_type === 'Medicine'
                        ? 'bg-green-100 text-green-700'
                        : 'bg-purple-100 text-purple-700'
                    }`}>
                      {medicine.product_type}
                    </span>
                    {medicine.product_type === 'Medicine' && (
                      <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
                        medicine.classification === 'Generic'
                          ? 'bg-blue-100 text-blue-700'
                          : 'bg-purple-100 text-purple-700'
                      }`}>
                        {medicine.classification}
                      </span>
                    )}
                  </div>

                  <div className="mb-2 grid grid-cols-2 gap-2 text-xs">
                    {medicine.product_type === 'Medicine' && (
                      <div className="rounded bg-slate-50 p-2">
                        <p className="text-slate-600">Category</p>
                        <p className="font-medium text-slate-900">{medicine.category}</p>
                      </div>
                    )}
                    <div className="rounded bg-slate-50 p-2">
                      <p className="text-slate-600">Strength / Size</p>
                      <p className="font-medium text-slate-900">{formatStrength(medicine.strength)}</p>
                    </div>
                    <div className="rounded bg-slate-50 p-2">
                      <p className="text-slate-600">Price</p>
                      <p className="font-semibold text-emerald-700">{formatCurrency(getPriceByMode(medicine as any, priceMode))}</p>
                      <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                        Cost: <span className="text-slate-700">{formatCurrency(medicine.cost_price)}</span>
                      </p>
                    </div>
                    <div className="rounded bg-slate-50 p-2">
                      <p className="text-slate-600">Stock</p>
                      <p className="font-semibold text-slate-900">{medicine.quantity_in_stock}</p>
                    </div>
                    <div className="rounded bg-slate-50 p-2">
                      <p className="text-slate-600">Nearest Expiry</p>
                      <p className="font-medium text-slate-900">{formatDate(nearestExpiry)}</p>
                    </div>
                    <div className="rounded bg-slate-50 p-2">
                      <p className="text-slate-600">Supplier</p>
                      <p className="font-medium text-slate-900">{medicine.supplier?.supplier_name ?? 'No supplier'}</p>
                    </div>
                  </div>

                  <div className="mb-2 flex flex-wrap gap-1">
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

                  {isAdmin && (
                    <div className="flex gap-2">
                      <Link
                        href={`/medicines/edit/${medicine.id}`}
                        className="btn-primary flex-1 px-3 py-2 text-xs"
                      >
                        Edit
                      </Link>
                      <DeleteButton
                        id={medicine.id}
                        medicineName={medicine.medicine_name}
                        onDelete={onUpdate}
                        className="btn-danger flex-1 px-3 py-2 text-xs"
                      />
                    </div>
                  )}

                  {isExpanded && (
                    <div className="mt-3 rounded-xl border border-emerald-100 bg-emerald-50/40 p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900">Active batches</p>
                        <p className="text-xs text-slate-500">{batches.length} batch{batches.length !== 1 ? 'es' : ''}</p>
                      </div>
                      {batches.length === 0 ? (
                        <p className="text-sm text-slate-500">No active batches for this medicine.</p>
                      ) : (
                        <div className="space-y-2">
                          {batches.map((batch) => (
                            <div key={batch.id} className="rounded-lg border border-slate-200 bg-white p-3">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="text-sm font-semibold text-slate-900">Batch #{batch.batch_number}</p>
                                  <p className="text-xs text-slate-500">{batch.supplier?.supplier_name ?? 'No supplier'}</p>
                                </div>
                                <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-700">
                                  {batch.quantity_remaining} left
                                </span>
                              </div>
                              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                                <div className="rounded bg-slate-50 p-2">
                                  <p className="text-slate-500">Expiry</p>
                                  <p className="font-semibold text-slate-900">{formatDate(batch.expiry_date)}</p>
                                </div>
                                <div className="rounded bg-slate-50 p-2">
                                  <p className="text-slate-500">Received</p>
                                  <p className="font-semibold text-slate-900">{batch.quantity_received}</p>
                                </div>
                                <div className="rounded bg-slate-50 p-2">
                                  <p className="text-slate-500">Cost</p>
                                  <p className="font-semibold text-slate-900">{formatCurrency(batch.cost_price)}</p>
                                </div>
                                <div className="rounded bg-slate-50 p-2">
                                  <p className="text-slate-500">Sell</p>
                                  <p className="font-semibold text-emerald-700">{formatCurrency(batch.selling_price)}</p>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>
      </div>
      {pagination && onPageChange && (
        <Pagination
          page={pagination.page}
          totalPages={pagination.totalPages}
          total={pagination.total}
          pageSize={pagination.limit}
          itemLabel="inventory items"
          onPageChange={onPageChange}
        />
      )}
    </div>
  )
}

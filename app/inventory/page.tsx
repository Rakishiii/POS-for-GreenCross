'use client'

import { useCallback, useEffect, useState } from 'react'
import { getStoredUser, type SessionUser } from '@/lib/session'
import MedicinesSearch, { type MedicineFilters } from '../medicines/MedicinesSearch'
import PrintReportLink from '@/app/components/PrintReportLink'
import { roleAtLeast } from '@/lib/roles'

const PAGE_SIZE = 30
const DEFAULT_FILTERS: MedicineFilters = {
  searchQuery: '',
  productTypeFilter: 'All',
  classificationFilter: 'All',
  categoryFilter: 'All',
}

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
  const [refreshing, setRefreshing] = useState(false)
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null)
  const [filters, setFilters] = useState<MedicineFilters>(DEFAULT_FILTERS)
  const [page, setPage] = useState(1)
  const [categories, setCategories] = useState<string[]>([])
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  })
  const [error, setError] = useState('')

  useEffect(() => {
    setCurrentUser(getStoredUser())
  }, [])

  const fetchMedicines = useCallback(async () => {
    setRefreshing(true)
    setError('')
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
        search: filters.searchQuery,
        productType: filters.productTypeFilter,
        classification: filters.classificationFilter,
        category: filters.categoryFilter,
      })
      const response = await fetch(`/api/medicines?${params.toString()}`, {
        cache: 'no-store',
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to load inventory')
      setMedicines(Array.isArray(data.items) ? data.items : [])
      setCategories(Array.isArray(data.categories) ? data.categories : [])
      if (data.pagination) {
        setPagination(data.pagination)
        if (data.pagination.page !== page) setPage(data.pagination.page)
      }
    } catch (error) {
      console.error('Error fetching medicines:', error)
      setError(error instanceof Error ? error.message : 'Failed to load inventory')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [filters, page])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchMedicines()
    }, filters.searchQuery ? 250 : 0)

    return () => window.clearTimeout(timer)
  }, [fetchMedicines, filters.searchQuery])

  const canManage = roleAtLeast(currentUser?.role, 'Pharmacist')
  const printParams = new URLSearchParams({
    search: filters.searchQuery,
    productType: filters.productTypeFilter,
    classification: filters.classificationFilter,
    category: filters.categoryFilter,
  }).toString()

  if (loading) return <div className="py-8 text-center text-sm text-slate-500">Loading inventory...</div>

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Inventory</h1>
          <p className="mt-1 text-sm text-slate-600">Stock levels and availability</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {refreshing && <p className="text-xs font-medium text-emerald-700">Updating inventory...</p>}
          <PrintReportLink href={`/print/inventory?${printParams}`} label="Print inventory" />
          <PrintReportLink href={`/print/inventory?${printParams}&count=1`} label="Print count sheet" />
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      {!canManage && (
        <div className="card mb-4 border-emerald-200/80 bg-gradient-to-r from-white to-emerald-50/80 p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700">
            Read Only
          </p>
          <p className="mt-1 text-sm font-medium text-slate-700">
            Sign in as Pharmacist, Manager, or Admin to edit or delete products.
          </p>
        </div>
      )}

      <MedicinesSearch
        medicines={medicines}
        isAdmin={canManage}
        onUpdate={() => void fetchMedicines()}
        filters={filters}
        onFiltersChange={(nextFilters) => {
          setFilters(nextFilters)
          setPage(1)
        }}
        pagination={pagination}
        categories={categories}
        onPageChange={setPage}
      />
    </div>
  )
}

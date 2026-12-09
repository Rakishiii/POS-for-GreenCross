'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import ErrorModal from '@/app/components/ErrorModal'
import ConfirmModal from '@/app/components/ConfirmModal'
import { isPastDate, priceWarnings } from '@/lib/price-warnings'
import { getLocalDateInputValue } from '@/lib/shift-date'
import { getPriceByMode, usePriceMode } from '@/lib/pricing'
import { productLabel } from '@/lib/product-label'
import { formatExpiry } from '@/lib/format'
import { MAX_STOCK_QUANTITY } from '@/lib/validation'

type Medicine = {
  id: number
  medicine_name: string
  strength?: string | null
  dosage_form?: string | null
  quantity_in_stock: number
  cost_price: number
  selling_price: number
  expiry_date: string
}

type Supplier = {
  id: number
  supplier_name: string
}

export default function AddBatchForm() {
  const router = useRouter()
  const [medicines, setMedicines] = useState<Medicine[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [medicineSearch, setMedicineSearch] = useState('')
  const [showMedicineSuggestions, setShowMedicineSuggestions] = useState(false)
  const [supplierSearch, setSupplierSearch] = useState('')
  const [showSupplierSuggestions, setShowSupplierSuggestions] = useState(false)

  const [formData, setFormData] = useState({
    medicine_id: '',
    supplier_id: '',
    supplier_name: '',
    batch_number: '',
    quantity_received: '',
    expiry_date: '',
    cost_price: '',
    wholesaler_price: '',
    reseller_price: '',
    selling_price: '',
    notes: '',
  })
  const [priceMode] = usePriceMode()
  const [pendingWarnings, setPendingWarnings] = useState<string[]>([])

  useEffect(() => {
    const selectedMedicine = medicines.find((medicine) => medicine.id === parseInt(formData.medicine_id))
    if (!selectedMedicine) return

    setFormData((prev) => ({
      ...prev,
      cost_price: prev.cost_price || String(selectedMedicine.cost_price ?? 0),
      wholesaler_price: prev.wholesaler_price || String((selectedMedicine as any).wholesaler_price ?? 0),
      reseller_price: prev.reseller_price || String((selectedMedicine as any).reseller_price ?? 0),
      selling_price: prev.selling_price || String(selectedMedicine.selling_price ?? 0),
    }))
  }, [formData.medicine_id, medicines])

  useEffect(() => {
    if (!formData.medicine_id) {
      setMedicineSearch('')
      return
    }

    const selectedMedicine = medicines.find((medicine) => medicine.id === parseInt(formData.medicine_id))
    if (!selectedMedicine) return

    setMedicineSearch(
      `${productLabel(selectedMedicine)} (Stock: ${selectedMedicine.quantity_in_stock}, Price: ${new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(getPriceByMode(selectedMedicine as any, priceMode))})`
    )
  }, [formData.medicine_id, medicines])

  useEffect(() => {
    const loadData = async () => {
      try {
        const [medicinesRes, suppliersRes] = await Promise.all([
          fetch('/api/medicines'),
          fetch('/api/suppliers'),
        ])

        if (!medicinesRes.ok) throw new Error('Failed to load medicines')
        if (!suppliersRes.ok) throw new Error('Failed to load suppliers')

        const medicineData = await medicinesRes.json()
        const supplierData = await suppliersRes.json()

        setMedicines(medicineData)
        setSuppliers(supplierData)
      } catch (err: any) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    }

    loadData()
  }, [])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }))
  }

  const handleMedicineSearch = (value: string) => {
    setMedicineSearch(value)
    setFormData((prev) => ({
      ...prev,
      medicine_id: '',
    }))
    setShowMedicineSuggestions(value.trim().length > 0)
  }

  const handleMedicineSelect = (medicine: Medicine) => {
    setFormData((prev) => ({
      ...prev,
      medicine_id: String(medicine.id),
    }))
    setMedicineSearch(
      `${productLabel(medicine)} (Stock: ${medicine.quantity_in_stock}, Price: ₱${medicine.selling_price.toFixed(2)})`
    )
    setShowMedicineSuggestions(false)
  }

  const filteredMedicines = medicines.filter((medicine) => {
    const query = medicineSearch.trim().toLowerCase()
    if (!query) return true

    const searchable = [
      medicine.medicine_name,
      String(medicine.quantity_in_stock),
      medicine.cost_price.toString(),
      medicine.selling_price.toString(),
      medicine.expiry_date,
    ]

    return searchable.some((value) => value.toLowerCase().includes(query))
  })

  const handleSupplierSearch = (value: string) => {
    setSupplierSearch(value)
    setFormData((prev) => ({
      ...prev,
      supplier_id: '',
      supplier_name: value,
    }))
    setShowSupplierSuggestions(value.length > 0)
  }

  const handleSupplierSelect = (supplier: Supplier) => {
    setFormData((prev) => ({
      ...prev,
      supplier_id: String(supplier.id),
      supplier_name: supplier.supplier_name,
    }))
    setSupplierSearch(supplier.supplier_name)
    setShowSupplierSuggestions(false)
  }

  const filteredSuppliers = suppliers.filter((sup) =>
    sup.supplier_name.toLowerCase().includes(supplierSearch.toLowerCase())
  )

  const selectedMedicine = medicines.find((medicine) => medicine.id === parseInt(formData.medicine_id))
  const selectAllOnFocus = (e: React.FocusEvent<HTMLInputElement>) => e.target.select()

  const handleSubmit = async (e: React.FormEvent, confirmed = false) => {
    e.preventDefault()
    setError('')
    if (isPastDate(formData.expiry_date)) {
      setError('The expiry date is in the past. Expired stock cannot be added.')
      return
    }
    if (!confirmed) {
      const warnings = priceWarnings({
        cost: Number(formData.cost_price) || 0,
        selling: Number(formData.selling_price) || 0,
        wholesaler: Number(formData.wholesaler_price) || 0,
        reseller: Number(formData.reseller_price) || 0,
        previousSelling: selectedMedicine?.selling_price ?? 0,
      })
      if (formData.expiry_date === getLocalDateInputValue(new Date())) warnings.push('This batch expires today, so it can only be sold today.')
      if (warnings.length > 0) {
        setPendingWarnings(warnings)
        return
      }
    }
    setSubmitting(true)

    try {
      // Validate required fields
      if (!formData.medicine_id || !formData.batch_number || !formData.quantity_received || !formData.expiry_date) {
        throw new Error('Please fill in all required fields')
      }

      if (!formData.cost_price || !formData.selling_price) {
        throw new Error('Please enter both cost price and selling price')
      }
      if (!(Number(formData.selling_price) > 0)) throw new Error('Selling price must be above ₱0.')

      const quantityReceived = Number(formData.quantity_received)
      if (!Number.isInteger(quantityReceived) || quantityReceived < 1 || quantityReceived > MAX_STOCK_QUANTITY) {
        throw new Error(`Quantity received must be between 1 and ${MAX_STOCK_QUANTITY.toLocaleString()}`)
      }

      const batchPayload = {
        medicine_id: parseInt(formData.medicine_id),
        supplier_id: formData.supplier_id ? parseInt(formData.supplier_id) : undefined,
        supplier_name: formData.supplier_name || undefined,
        batch_number: formData.batch_number,
        quantity_received: quantityReceived,
        quantity_remaining: quantityReceived,
        expiry_date: formData.expiry_date,
          cost_price: parseFloat(formData.cost_price),
          wholesaler_price: parseFloat(formData.wholesaler_price || '0'),
          reseller_price: parseFloat(formData.reseller_price || '0'),
          selling_price: parseFloat(formData.selling_price),
        notes: formData.notes || null,
      }

      const res = await fetch('/api/batches', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(batchPayload),
      })

      if (!res.ok) {
        const errorData = await res.json()
        throw new Error(errorData.error || 'Failed to add batch')
      }

      // Success - redirect to medicines or show success message
      router.push('/medicines?batch=added')
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return <div className="py-8 text-center text-sm text-slate-500">Loading...</div>
  }

  return (
    <div className="max-w-2xl">
      <div className="mb-6">
        <h1>Add batch</h1>
        <p className="mt-1 text-sm text-slate-600">Record a new stock arrival for an existing medicine.</p>
      </div>

      {error && (
        <ErrorModal
          open={!!error}
          title="Error"
          message={error}
          onClose={() => setError('')}
        />
      )}

      <ConfirmModal
        open={pendingWarnings.length > 0}
        title="Check before saving"
        message={`${pendingWarnings.join(' ')} Save this batch anyway?`}
        confirmLabel="Save anyway"
        loading={submitting}
        onConfirm={() => {
          setPendingWarnings([])
          void handleSubmit({ preventDefault() {} } as React.FormEvent, true)
        }}
        onClose={() => setPendingWarnings([])}
      />

      <form onSubmit={handleSubmit} className="space-y-5 rounded-xl border border-slate-200 bg-white p-5">
        {/* Medicine Selection */}
        <div>
          <label htmlFor="medicine_id" className="block text-sm font-semibold text-slate-900">
            Medicine <span className="text-red-600">*</span>
          </label>
          <div className="relative mt-1">
            <input
              id="medicine_id"
              type="text"
              value={medicineSearch}
              onChange={(e) => handleMedicineSearch(e.target.value)}
              onFocus={() => medicineSearch.trim() && setShowMedicineSuggestions(true)}
              placeholder="Search medicine by name, stock, price, or expiry..."
              autoComplete="off"
              className="input-field w-full"
            />
            <input type="hidden" name="medicine_id" value={formData.medicine_id} required />
            {showMedicineSuggestions && (
              <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-auto rounded-lg border border-slate-200 bg-white">
                {filteredMedicines.length > 0 ? (
                  filteredMedicines.map((med) => (
                    <button
                      key={med.id}
                      type="button"
                      onClick={() => handleMedicineSelect(med)}
                      className="w-full border-b border-slate-100 px-3 py-2 text-left text-sm hover:bg-slate-50 last:border-b-0"
                    >
                      <span className="block font-medium text-slate-900">{productLabel(med)}</span>
                      <span className="block text-xs text-slate-500">
                        Stock: {med.quantity_in_stock} | Price: {new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(getPriceByMode(med as any, priceMode))} | Expiry: {med.expiry_date ? formatExpiry(med.expiry_date) : 'N/A'}
                      </span>
                    </button>
                  ))
                ) : (
                  <div className="px-3 py-2 text-sm text-slate-500">No matching medicines found.</div>
                )}
              </div>
            )}
          </div>
          {!formData.medicine_id && medicineSearch.trim() && (
            <p className="mt-1 text-xs text-amber-700">Pick one of the matching medicines above. Freeform entry is disabled.</p>
          )}
        </div>

        {/* Supplier Selection */}
        <div>
          <label htmlFor="supplier_name" className="block text-sm font-semibold text-slate-900">
            Supplier <span className="text-slate-500">(Optional)</span>
          </label>
          <div className="relative mt-1">
            <input
              type="text"
              id="supplier_name"
              placeholder="Type to search or add new supplier..."
              value={supplierSearch}
              onChange={(e) => handleSupplierSearch(e.target.value)}
              onFocus={() => supplierSearch && setShowSupplierSuggestions(true)}
              className="input-field w-full"
            />
            {showSupplierSuggestions && filteredSuppliers.length > 0 && (
              <div className="absolute top-full left-0 right-0 z-10 mt-1 rounded-lg border border-slate-200 bg-white">
                {filteredSuppliers.map((supplier) => (
                  <button
                    key={supplier.id}
                    type="button"
                    onClick={() => handleSupplierSelect(supplier)}
                    className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                  >
                    {supplier.supplier_name}
                  </button>
                ))}
              </div>
            )}
            {supplierSearch && filteredSuppliers.length === 0 && (
              <p className="mt-1 text-xs text-slate-500">
                No matching suppliers. A new one will be created with this name.
              </p>
            )}
          </div>
        </div>

        {/* Batch Number */}
        <div>
          <label htmlFor="batch_number" className="block text-sm font-semibold text-slate-900">
            Batch Number <span className="text-red-600">*</span>
          </label>
          <input
            type="text"
            id="batch_number"
            name="batch_number"
            value={formData.batch_number}
            onChange={handleChange}
            placeholder="e.g., RK-2026-05-001, LOT-12345"
            required
            className="input-field mt-1"
          />
        </div>

        {/* Quantity Received */}
        <div>
          <label htmlFor="quantity_received" className="block text-sm font-semibold text-slate-900">
            Quantity Received <span className="text-red-600">*</span>
          </label>
          <input
            type="number"
            id="quantity_received"
            name="quantity_received"
            value={formData.quantity_received}
            onChange={handleChange}
            placeholder="e.g., 100"
            min="1"
            max={MAX_STOCK_QUANTITY}
            required
            className="input-field mt-1"
          />
          <p className="mt-1 text-xs text-slate-500">This will be added to the medicine's current stock.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="cost_price" className="block text-sm font-semibold text-slate-900">
              Cost Price (per pc) <span className="text-red-600">*</span>
            </label>
            <input
              type="number"
              id="cost_price"
              name="cost_price"
              value={formData.cost_price}
              onChange={handleChange}
              onFocus={selectAllOnFocus}
              placeholder="e.g., 8.50"
              min="0"
              step="0.01"
              required
              className="input-field mt-1"
            />
          </div>

          <div>
            <label htmlFor="wholesaler_price" className="block text-sm font-semibold text-slate-900">
              Wholesaler Price (per pc)
            </label>
            <input
              type="number"
              id="wholesaler_price"
              name="wholesaler_price"
              value={formData.wholesaler_price}
              onChange={handleChange}
              onFocus={selectAllOnFocus}
              placeholder="e.g., 9.50"
              min="0"
              step="0.01"
              className="input-field mt-1"
            />
          </div>

          <div>
            <label htmlFor="reseller_price" className="block text-sm font-semibold text-slate-900">
              Reseller Price (per pc)
            </label>
            <input
              type="number"
              id="reseller_price"
              name="reseller_price"
              value={formData.reseller_price}
              onChange={handleChange}
              onFocus={selectAllOnFocus}
              placeholder="e.g., 10.00"
              min="0"
              step="0.01"
              className="input-field mt-1"
            />
          </div>

          <div>
            <label htmlFor="selling_price" className="block text-sm font-semibold text-slate-900">
              Selling Price (per pc) <span className="text-red-600">*</span>
            </label>
            <input
              type="number"
              id="selling_price"
              name="selling_price"
              value={formData.selling_price}
              onChange={handleChange}
              onFocus={selectAllOnFocus}
              placeholder="e.g., 12.00"
              min="0"
              step="0.01"
              required
              className="input-field mt-1"
            />
            {selectedMedicine && (
              <p className="mt-1 text-xs text-slate-500">Current price: ₱{selectedMedicine.selling_price.toFixed(2)}</p>
            )}
          </div>
        </div>

        {/* Expiry Date */}
        <div>
          <label htmlFor="expiry_date" className="block text-sm font-semibold text-slate-900">
            Expiry Date <span className="text-red-600">*</span>
          </label>
          <input
            type="date"
            id="expiry_date"
            name="expiry_date"
            value={formData.expiry_date}
            onChange={handleChange}
            min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)}
            required
            className="input-field mt-1"
          />
        </div>

        {/* Notes */}
        <div>
          <label htmlFor="notes" className="block text-sm font-semibold text-slate-900">
            Notes <span className="text-slate-500">(Optional)</span>
          </label>
          <textarea
            id="notes"
            name="notes"
            value={formData.notes}
            onChange={handleChange}
            placeholder="Any special notes about this batch..."
            rows={3}
            className="input-field mt-1"
          />
        </div>

        {/* Buttons */}
        <div className="flex gap-3 pt-4">
          <button
            type="submit"
            disabled={submitting}
            className="btn btn-primary flex-1"
          >
            {submitting ? 'Adding...' : 'Add Batch'}
          </button>
          <button
            type="button"
            onClick={() => router.back()}
            className="btn btn-secondary flex-1"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  )
}

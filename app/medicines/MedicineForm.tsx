'use client'

import { useRouter } from 'next/navigation'
import { FormEvent, useState } from 'react'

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

export default function MedicineForm({ medicine }: { medicine?: Medicine }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)

    const formData = new FormData(e.currentTarget)
    const data = {
      medicine_name: formData.get('medicine_name') as string,
      generic_name: formData.get('generic_name') as string,
      dosage_form: formData.get('dosage_form') as string,
      strength: formData.get('strength') as string,
      selling_price: parseFloat(formData.get('selling_price') as string),
      quantity_in_stock: parseInt(formData.get('quantity_in_stock') as string),
      expiry_date: new Date(formData.get('expiry_date') as string),
      reorder_level: parseInt(formData.get('reorder_level') as string),
      requires_prescription: formData.get('requires_prescription') === 'on',
    }

    try {
      const url = medicine ? `/api/medicines/${medicine.id}` : '/api/medicines'
      const method = medicine ? 'PUT' : 'POST'

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })

      if (res.ok) {
        router.push('/medicines')
        router.refresh()
      } else {
        alert('Failed to save medicine')
      }
    } catch {
      alert('Error saving medicine')
    } finally {
      setLoading(false)
    }
  }

  const defaultDate = medicine ? new Date(medicine.expiry_date).toISOString().split('T')[0] : ''

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Medicine Name</label>
          <input
            type="text"
            name="medicine_name"
            defaultValue={medicine?.medicine_name}
            required
            className="input-field"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Generic Name</label>
          <input
            type="text"
            name="generic_name"
            defaultValue={medicine?.generic_name}
            required
            className="input-field"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Dosage Form</label>
          <select
            name="dosage_form"
            defaultValue={medicine?.dosage_form}
            required
            className="input-field"
          >
            <option value="">Select form</option>
            <option value="Tablet">Tablet</option>
            <option value="Capsule">Capsule</option>
            <option value="Syrup">Syrup</option>
            <option value="Injection">Injection</option>
            <option value="Cream">Cream</option>
            <option value="Drops">Drops</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Strength</label>
          <input
            type="text"
            name="strength"
            placeholder="e.g. 500mg"
            defaultValue={medicine?.strength}
            required
            className="input-field"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Selling Price</label>
          <input
            type="number"
            name="selling_price"
            step="0.01"
            min="0"
            defaultValue={medicine?.selling_price}
            required
            className="input-field"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Quantity in Stock</label>
          <input
            type="number"
            name="quantity_in_stock"
            min="0"
            defaultValue={medicine?.quantity_in_stock}
            required
            className="input-field"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Expiry Date</label>
          <input
            type="date"
            name="expiry_date"
            defaultValue={defaultDate}
            required
            className="input-field"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Reorder Level</label>
          <input
            type="number"
            name="reorder_level"
            min="0"
            defaultValue={medicine?.reorder_level}
            required
            className="input-field"
          />
        </div>
      </div>

      <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
        <input
          type="checkbox"
          name="requires_prescription"
          id="requires_prescription"
          defaultChecked={medicine?.requires_prescription}
          className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
        />
        <span className="text-sm text-slate-700">Requires prescription</span>
      </label>

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={loading} className="btn-primary disabled:cursor-not-allowed disabled:opacity-60">
          {loading ? 'Saving...' : medicine ? 'Update Medicine' : 'Add Medicine'}
        </button>
        <button type="button" onClick={() => router.back()} className="btn-secondary">
          Cancel
        </button>
      </div>
    </form>
  )
}

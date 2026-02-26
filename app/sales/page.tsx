'use client'

import { useEffect, useState } from 'react'

interface SaleItem {
  id: string | number
  medicineName: string
  quantity: number
  price: number
}

interface Sale {
  id: string | number
  totalAmount: number
  discountAmount: number
  finalAmount: number
  paymentMethod: string
  pharmacistName: string
  createdAt: string
  items: SaleItem[]
}

export default function SalesPage() {
  const [sales, setSales] = useState<Sale[]>([])
  const [loading, setLoading] = useState(true)
  const [adminPassword, setAdminPassword] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [editingId, setEditingId] = useState<string | number | null>(null)
  const [editedQuantities, setEditedQuantities] = useState<Record<string, number>>({})

  useEffect(() => {
    fetchSales()
  }, [])

  async function fetchSales() {
    try {
      const response = await fetch('/api/sales')
      if (!response.ok) throw new Error('Failed to fetch')
      const data = await response.json()
      setSales(Array.isArray(data) ? data : [])
    } catch (error) {
      console.error('Error fetching sales:', error)
      setSales([])
    } finally {
      setLoading(false)
    }
  }

  function checkAdmin() {
    if (!adminPassword) {
      alert('Enter boss password')
      return false
    }
    if (adminPassword !== 'boss123') {
      alert('Wrong password')
      setAdminPassword('')
      return false
    }
    return true
  }

  function handleAdminLogin() {
    if (checkAdmin()) {
      setIsAdmin(true)
      setAdminPassword('')
    }
  }

  function handleAdminLogout() {
    setIsAdmin(false)
    setEditingId(null)
    setEditedQuantities({})
  }

  async function deleteSale(id: string | number) {
    if (!isAdmin) {
      alert('Admin access required')
      return
    }
    if (!confirm('Delete this sale permanently? This cannot be undone.')) return

    try {
      const response = await fetch(`/api/sales/${id}`, { method: 'DELETE' })
      if (response.ok) {
        setSales(sales.filter((sale) => sale.id !== id))
      } else {
        alert('Failed to delete sale')
      }
    } catch (error) {
      console.error('Error deleting sale:', error)
    }
  }

  async function saveEdit(saleId: string | number) {
    if (!isAdmin) {
      alert('Admin access required')
      return
    }

    try {
      const response = await fetch(`/api/sales/${saleId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quantities: editedQuantities }),
      })
      if (response.ok) {
        setEditingId(null)
        setEditedQuantities({})
        fetchSales()
      } else {
        alert('Failed to save changes')
      }
    } catch (error) {
      console.error('Error updating sale:', error)
    }
  }

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value)

  if (loading) return <div className="py-8 text-center text-sm text-slate-500">Loading sales...</div>

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-2xl font-semibold text-slate-900">Sales History</h1>
        <p className="mt-1 text-sm text-slate-600">View and manage transactions</p>
      </div>

      {!isAdmin ? (
        <div className="card mb-4 border-emerald-200/80 bg-gradient-to-r from-white to-emerald-50/80 p-3.5 sm:p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700">
                Restricted Actions
              </p>
              <p className="mt-1 text-sm font-medium text-slate-700">
                Boss access is required for edit and delete actions.
              </p>
            </div>

            <div className="flex w-full max-w-md gap-2">
              <input
                type="password"
                placeholder="Boss password"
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
          <p className="text-sm font-semibold text-emerald-900">Boss mode enabled</p>
          <button onClick={handleAdminLogout} className="btn-danger">
            Logout
          </button>
        </div>
      )}

      {sales.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500">No sales yet.</div>
      ) : (
        <div className="space-y-3">
          {sales.map((sale) => (
            <div key={sale.id} className="card p-4">
              <div className="mb-3 flex flex-col gap-2 border-b border-slate-200 pb-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-xs text-slate-500">
                    {new Date(sale.createdAt).toLocaleDateString('en-PH', {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                  <p className="mt-1 text-lg font-semibold text-emerald-700">
                    {formatCurrency(sale.finalAmount)}
                  </p>
                </div>

                {isAdmin && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        if (editingId === sale.id) {
                          saveEdit(sale.id)
                        } else {
                          setEditingId(sale.id)
                          const quantities: Record<string, number> = {}
                          sale.items.forEach((item) => {
                            quantities[String(item.id)] = item.quantity
                          })
                          setEditedQuantities(quantities)
                        }
                      }}
                      className="btn-primary"
                    >
                      {editingId === sale.id ? 'Save' : 'Edit'}
                    </button>
                    <button
                      onClick={() => deleteSale(sale.id)}
                      disabled={editingId === sale.id}
                      className="btn-danger disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[520px] text-sm">
                  <thead className="bg-slate-50">
                    <tr className="border-b border-slate-200">
                      <th className="px-3 py-2 text-left font-semibold text-slate-600">Medicine</th>
                      <th className="px-3 py-2 text-center font-semibold text-slate-600">Qty</th>
                      <th className="px-3 py-2 text-right font-semibold text-slate-600">Price</th>
                      <th className="px-3 py-2 text-right font-semibold text-slate-600">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sale.items.map((item) => {
                      const quantityKey = String(item.id)
                      const activeQuantity = editedQuantities[quantityKey] ?? item.quantity

                      return (
                        <tr key={item.id} className="border-b border-slate-100 last:border-b-0">
                          <td className="px-3 py-2 text-slate-800">{item.medicineName}</td>
                          <td className="px-3 py-2 text-center">
                            {editingId === sale.id && isAdmin ? (
                              <input
                                type="number"
                                min="1"
                                value={activeQuantity}
                                onChange={(e) =>
                                  setEditedQuantities({
                                    ...editedQuantities,
                                    [quantityKey]: parseInt(e.target.value) || item.quantity,
                                  })
                                }
                                className="w-16 rounded-md border border-slate-300 px-2 py-1 text-center text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                              />
                            ) : (
                              item.quantity
                            )}
                          </td>
                          <td className="px-3 py-2 text-right text-slate-700">{formatCurrency(item.price)}</td>
                          <td className="px-3 py-2 text-right font-medium text-slate-800">
                            {formatCurrency(item.quantity * item.price)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                <span>Payment: {sale.paymentMethod}</span>
                <span>Pharmacist: {sale.pharmacistName}</span>
                {sale.discountAmount > 0 && (
                  <span className="font-medium text-emerald-700">
                    Discount: {formatCurrency(sale.discountAmount)}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

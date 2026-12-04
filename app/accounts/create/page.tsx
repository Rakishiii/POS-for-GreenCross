'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getStoredUser, type SessionUser } from '@/lib/session'
import Link from 'next/link'

export default function CreateAccountPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    role: 'Cashier',
  })

  useEffect(() => {
    const user = getStoredUser()
    setCurrentUser(user)

    if (!user || user.role !== 'Admin') {
      router.push('/dashboard')
      return
    }

    setLoading(false)
  }, [router])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target
    setFormData(prev => ({
      ...prev,
      [name]: value
    }))
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError('')
    setSuccess(false)

    // Validation
    if (!formData.name.trim() || !formData.email.trim() || !formData.password) {
      setError('All fields are required')
      return
    }

    if (formData.password !== formData.confirmPassword) {
      setError('Passwords do not match')
      return
    }

    if (formData.password.length < 6) {
      setError('Password must be at least 6 characters')
      return
    }

    setSubmitting(true)

    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: formData.name,
          email: formData.email,
          password: formData.password,
          role: formData.role,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Failed to create account')
      }

      setSuccess(true)
      setFormData({
        name: '',
        email: '',
        password: '',
        confirmPassword: '',
        role: 'Cashier',
      })

      // Redirect after 2 seconds
      setTimeout(() => {
        router.push('/accounts')
      }, 2000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create account')
    } finally {
      setSubmitting(false)
    }
  }

  if (!currentUser || currentUser.role !== 'Admin') return null
  if (loading) return <div className="py-8 text-center text-sm text-slate-500">Loading...</div>

  return (
    <div className="mx-auto max-w-md">
      <div className="mb-4">
        <Link href="/accounts" className="text-sm font-semibold text-emerald-700 hover:text-emerald-800">
          &larr; Back to Accounts
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">Create Account</h1>
        <p className="mt-1 text-sm text-slate-600">Add a staff login and choose what they can access</p>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</div>
      )}

      {success && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          Account created. Returning to Accounts...
        </div>
      )}

      <form onSubmit={handleSubmit} className="card space-y-4 p-4 sm:p-5">
        <label className="block text-sm font-semibold text-slate-700">
          Name
          <input
            type="text"
            name="name"
            value={formData.name}
            onChange={handleChange}
            className="input-field mt-1"
            placeholder="Employee name"
            disabled={submitting}
            autoComplete="off"
          />
        </label>

        <label className="block text-sm font-semibold text-slate-700">
          Email
          <input
            type="email"
            name="email"
            value={formData.email}
            onChange={handleChange}
            className="input-field mt-1"
            placeholder="user@example.com"
            disabled={submitting}
            autoComplete="off"
          />
        </label>

        <label className="block text-sm font-semibold text-slate-700">
          Role
          <select name="role" value={formData.role} onChange={handleChange} className="input-field mt-1" disabled={submitting}>
            <option value="Cashier">Cashier: sales only</option>
            <option value="Pharmacist">Pharmacist: sales and products</option>
            <option value="Manager">Manager: adds reports, voids, shift close</option>
            <option value="Admin">Admin: full access</option>
          </select>
        </label>

        <label className="block text-sm font-semibold text-slate-700">
          Password
          <input
            type="password"
            name="password"
            value={formData.password}
            onChange={handleChange}
            className="input-field mt-1"
            placeholder="Minimum 6 characters"
            disabled={submitting}
            autoComplete="new-password"
          />
        </label>

        <label className="block text-sm font-semibold text-slate-700">
          Confirm password
          <input
            type="password"
            name="confirmPassword"
            value={formData.confirmPassword}
            onChange={handleChange}
            className="input-field mt-1"
            placeholder="Type the password again"
            disabled={submitting}
            autoComplete="new-password"
          />
        </label>

        <button type="submit" disabled={submitting} className="btn-primary w-full disabled:opacity-60">
          {submitting ? 'Creating...' : 'Create Account'}
        </button>
      </form>
    </div>
  )
}

'use client'

import Link from 'next/link'
import { type FormEvent, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getStoredUser, setStoredUser } from '@/lib/session'

export default function SignupPage() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState('Cashier')
  const [loading, setLoading] = useState(false)
  const [sessionChecked, setSessionChecked] = useState(false)

  useEffect(() => {
    setSessionChecked(true)
    const currentUser = getStoredUser()
    
    if (!currentUser) {
      // Not logged in, redirect to login
      router.replace('/login')
      return
    }
    
    if (currentUser.role !== 'Admin') {
      // Not an admin, redirect to dashboard
      router.replace('/dashboard')
      return
    }
    
    // Admin user accessing old signup page, redirect to accounts page
    router.replace('/accounts')
  }, [router])

  if (!sessionChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top,_rgba(16,185,129,0.18),_transparent_38%),linear-gradient(180deg,_#f8fffb_0%,_#edfdf4_100%)] px-4 py-10">
        <div className="rounded-2xl border border-emerald-100 bg-white px-5 py-4 text-sm font-medium text-emerald-900 shadow-sm">
          Loading...
        </div>
      </div>
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)

    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, role }),
      })
      const data = await response.json()

      if (!response.ok) {
        alert(data.error || 'Failed to create account')
        return
      }

      setStoredUser(data.user)
      router.push('/dashboard')
      router.refresh()
    } catch {
      alert('Failed to create account')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top,_rgba(16,185,129,0.18),_transparent_38%),linear-gradient(180deg,_#f8fffb_0%,_#edfdf4_100%)] px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-emerald-100 bg-white/95 p-6 shadow-[0_18px_60px_rgba(15,23,42,0.12)] backdrop-blur">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-emerald-700">
          GreenCross Pharmacy POS
        </p>
        <h1 className="mt-2 text-3xl font-semibold text-slate-900">Create Account</h1>
        <p className="mt-1 text-sm text-slate-600">Add a staff login with name, email, and password.</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="signup-name" className="mb-1 block text-sm font-medium text-slate-700">Full Name</label>
            <input
              id="signup-name"
              name="name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="input-field"
              placeholder="Juan Dela Cruz"
              required
            />
          </div>
          <div>
            <label htmlFor="signup-email" className="mb-1 block text-sm font-medium text-slate-700">Email</label>
            <input
              id="signup-email"
              name="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="input-field"
              placeholder="name@pharmacy.com"
              required
            />
          </div>
          <div>
            <label htmlFor="signup-password" className="mb-1 block text-sm font-medium text-slate-700">Password</label>
            <input
              id="signup-password"
              name="password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="input-field"
              placeholder="At least 6 characters"
              required
            />
          </div>
          <div>
            <label htmlFor="signup-role" className="mb-1 block text-sm font-medium text-slate-700">Role</label>
            <select id="signup-role" name="role" value={role} onChange={(event) => setRole(event.target.value)} className="input-field">
              <option value="Cashier">Cashier</option>
              <option value="Pharmacist">Pharmacist</option>
              <option value="Manager">Manager</option>
              <option value="Admin">Admin</option>
            </select>
          </div>
          <button type="submit" className="btn-success w-full justify-center py-2.5" disabled={loading}>
            {loading ? 'Creating account...' : 'Create Account'}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-slate-600">
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-emerald-700 hover:text-emerald-800">
            Login
          </Link>
        </p>
      </div>
    </div>
  )
}

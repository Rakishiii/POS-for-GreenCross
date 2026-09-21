'use client'

import { type FormEvent, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { consumeLogoutMessage, getStoredUser, setStoredUser } from '@/lib/session'
import ErrorModal from '@/app/components/ErrorModal'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [sessionChecked, setSessionChecked] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null)

  useEffect(() => {
    const storedUser = getStoredUser()
    const logoutMessage = consumeLogoutMessage()
    if (logoutMessage) {
      setNoticeMessage(logoutMessage)
    }

    setSessionChecked(true)
    if (storedUser) {
      router.replace('/dashboard')
    }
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
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const data = await response.json()

      if (!response.ok) {
        setErrorMessage(data.error || 'Failed to log in')
        return
      }

      setStoredUser(data.user)
      // Manually trigger storage event to notify AppShell listeners
      window.dispatchEvent(new Event('storage'))
      // Wait a tiny bit to ensure event propagates before redirecting
      await new Promise(resolve => setTimeout(resolve, 50))
      router.replace('/dashboard')
    } catch {
      setErrorMessage('Failed to log in')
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
        <h1 className="mt-2 text-3xl font-semibold text-slate-900">Login</h1>
        <p className="mt-1 text-sm text-slate-600">Enter your email and password to continue.</p>
        {noticeMessage && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
            {noticeMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <ErrorModal open={!!errorMessage} message={errorMessage} onClose={() => setErrorMessage(null)} />
            <label htmlFor="login-email" className="mb-1 block text-sm font-medium text-slate-700">Email</label>
            <input
              id="login-email"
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
            <label htmlFor="login-password" className="mb-1 block text-sm font-medium text-slate-700">Password</label>
            <input
              id="login-password"
              name="password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="input-field"
              placeholder="Your password"
              required
            />
          </div>
          <button type="submit" className="btn-success w-full justify-center py-2.5" disabled={loading}>
            {loading ? 'Logging in...' : 'Login'}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-slate-600">
          Contact your administrator to create an account.
        </p>
      </div>
    </div>
  )
}

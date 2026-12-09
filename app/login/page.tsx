'use client'

import { type FormEvent, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { consumeLogoutMessage, setStoredUser } from '@/lib/session'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [sessionChecked, setSessionChecked] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null)

  // Redirecting an already logged-in user is handled by AppShell after it confirms the server session.
  useEffect(() => {
    const logoutMessage = consumeLogoutMessage()
    if (logoutMessage) {
      setNoticeMessage(logoutMessage)
    }
    setSessionChecked(true)
  }, [])

  if (!sessionChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top,_rgba(16,185,129,0.18),_transparent_38%),linear-gradient(180deg,_#f8fffb_0%,_#edfdf4_100%)] px-4 py-10">
        <div className="border border-emerald-100 bg-white px-5 py-4 text-sm font-medium text-emerald-900 shadow-sm">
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
      // Notify AppShell, which then opens the dashboard.
      window.dispatchEvent(new Event('storage'))
      router.replace('/dashboard')
    } catch {
      // fetch only throws (or returns a non-JSON page) when the server can't be reached; a wrong password is handled above.
      setErrorMessage('No connection to the server. Check the network or the store computer and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-white md:flex-row">
      <div className="flex items-center justify-center bg-ink px-6 py-8 md:w-[44%] md:py-0">
        <img
          src="/icons/greencross-pill-logo-sm.png"
          alt="Green Cross Drug Store"
          width={480}
          height={192}
          className="h-auto w-[220px] md:w-[min(360px,80%)]"
        />
      </div>

      <main className="flex flex-1 items-center justify-center px-6 py-10">
        <div className="w-full max-w-sm">
          <h1>Log in</h1>
          <p className="mt-1 text-slate-600">Use the email and password your administrator gave you.</p>

          {noticeMessage && (
            <p className="mt-5 rounded-md border border-brand-200 bg-brand-50 px-4 py-3 text-brand-900" role="status">
              {noticeMessage}
            </p>
          )}
          {errorMessage && (
            <p className="mt-5 rounded-md border border-red-200 bg-red-50 px-4 py-3 font-bold text-red-800" role="alert">
              {errorMessage}
            </p>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <label className="block font-bold text-slate-700">
              Email
              <input
                id="login-email"
                name="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="input-field mt-1 font-normal"
                autoComplete="username"
                autoFocus
                required
              />
            </label>
            <label className="block font-bold text-slate-700">
              Password
              <input
                id="login-password"
                name="password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="input-field mt-1 font-normal"
                autoComplete="current-password"
                required
              />
            </label>
            <button type="submit" className="btn-primary w-full py-3 text-base" disabled={loading}>
              {loading ? 'Logging in...' : 'Log in'}
            </button>
          </form>

          <p className="mt-6 text-sm text-slate-500">Forgot your password? Ask an Admin to reset it from the Accounts page.</p>
        </div>
      </main>
    </div>
  )
}

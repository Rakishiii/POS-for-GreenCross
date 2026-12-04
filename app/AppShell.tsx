'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { DesktopSidebarLinks, MobileTopLinks } from './SidebarLinks'
import { usePriceMode, type PriceMode } from '@/lib/pricing'
import { roleAtLeast } from '@/lib/roles'
import {
  clearStoredUser,
  forgetStoredUser,
  getStoredSessionStatus,
  touchStoredSessionActivity,
  updateStoredUser,
  type SessionUser,
} from '@/lib/session'

const AUTH_PATHS = ['/login', '/signup']
const SESSION_CHECK_INTERVAL_MS = 15000
const ACTIVITY_TOUCH_THROTTLE_MS = 15000

function sameUser(a: SessionUser | null | undefined, b: SessionUser | null | undefined) {
  if (!a || !b) return a === b
  return a.id === b.id && a.email === b.email && a.name === b.name && a.role === b.role
}

function PriceModeSelector({ id, className = '' }: { id: string; className?: string }) {
  const [mode, setMode] = usePriceMode()

  return (
    <select
      id={id}
      name="price_mode"
      value={mode}
      onChange={(e) => setMode(e.target.value as PriceMode)}
      className={`select-price-mode mt-1 ${className}`}
    >
      <option value="srp">SRP</option>
      <option value="reseller">Reseller</option>
      <option value="wholesaler">Wholesaler</option>
    </select>
  )
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [currentUser, setCurrentUser] = useState<SessionUser | null | undefined>(undefined)
  const [serverChecked, setServerChecked] = useState(false)
  const [priceMode, setPriceMode] = usePriceMode()

  const authPage = AUTH_PATHS.includes(pathname)
  // Print reports render as plain documents without the sidebar.
  const bareLayout = pathname.startsWith('/print/')
  const canChangePriceMode = roleAtLeast(currentUser?.role, 'Manager')

  const applyStatus = useCallback(() => {
    const user = getStoredSessionStatus().user
    setCurrentUser((existing) => (sameUser(existing, user) ? existing : user))
    return user
  }, [])

  const logout = useCallback(() => {
    clearStoredUser()
    setCurrentUser(null)
    router.replace('/login')
  }, [router])

  // Load the local session, then confirm it with the server (cookie may have expired).
  useEffect(() => {
    const localUser = applyStatus()
    let cancelled = false

    fetch('/api/auth/session', { cache: 'no-store' })
      .then(async (response) => {
        if (cancelled) return
        if (response.status === 401) {
          forgetStoredUser()
          setCurrentUser(null)
          return
        }
        if (!response.ok) return

        const data = await response.json()
        if (!localUser) {
          // Logged out on this device (e.g. idle timeout while offline): end the server session too.
          void fetch('/api/auth/logout', { method: 'POST' })
          return
        }
        if (data?.user) {
          updateStoredUser(data.user)
          applyStatus()
        }
      })
      .catch(() => {
        // Server unreachable: keep the local session so the POS can keep queueing sales.
      })
      .finally(() => {
        if (!cancelled) setServerChecked(true)
      })

    window.addEventListener('storage', applyStatus)
    window.addEventListener('focus', applyStatus)

    return () => {
      cancelled = true
      window.removeEventListener('storage', applyStatus)
      window.removeEventListener('focus', applyStatus)
    }
  }, [applyStatus])

  // Idle timeout: check periodically and record activity (throttled).
  useEffect(() => {
    if (authPage || !currentUser) return

    let lastTouch = 0
    const markActivity = () => {
      const now = Date.now()
      if (now - lastTouch < ACTIVITY_TOUCH_THROTTLE_MS) return
      lastTouch = now

      if (!touchStoredSessionActivity()) {
        setCurrentUser(null)
      }
    }

    const intervalId = window.setInterval(applyStatus, SESSION_CHECK_INTERVAL_MS)
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart', 'wheel']
    events.forEach((eventName) => window.addEventListener(eventName, markActivity, { passive: true }))

    return () => {
      window.clearInterval(intervalId)
      events.forEach((eventName) => window.removeEventListener(eventName, markActivity))
    }
  }, [applyStatus, authPage, currentUser])

  useEffect(() => {
    if (currentUser && !canChangePriceMode && priceMode !== 'srp') {
      setPriceMode('srp')
    }
  }, [canChangePriceMode, currentUser, priceMode, setPriceMode])

  useEffect(() => {
    if (currentUser === undefined) return

    if (!authPage && !currentUser) {
      router.replace('/login')
    } else if (authPage && currentUser && serverChecked) {
      router.replace('/dashboard')
    }
  }, [authPage, currentUser, router, serverChecked])

  // Print reports are checked on the server, so they can render before the local session loads.
  if (bareLayout) {
    return <>{children}</>
  }

  if (currentUser === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="rounded-2xl border border-emerald-100 bg-white px-5 py-4 text-sm font-medium text-emerald-900 shadow-sm">
          Loading session...
        </div>
      </div>
    )
  }

  if (authPage) {
    return <>{children}</>
  }

  const signedInLabel = currentUser ? `${currentUser.name} · ${currentUser.role}` : 'Loading...'

  return (
    <div className="min-h-screen md:flex">
      <aside className="no-print hidden w-64 border-r border-emerald-700/60 bg-gradient-to-b from-emerald-800 via-emerald-700 to-green-700 p-4 text-white md:sticky md:top-0 md:flex md:h-[100dvh] md:flex-col md:overflow-hidden">
        <Link href="/dashboard" className="flex shrink-0 items-center justify-center px-2 py-1">
          <img
            src="/icons/greencross-pill-logo-sm.png"
            alt="Green Cross Drug Store"
            width={220}
            height={86}
            className="block h-auto max-h-16 w-full max-w-[220px] object-contain xl:max-h-20"
          />
        </Link>

        <div className="mt-4 min-h-0 flex-1 overflow-y-auto pr-1">
          <DesktopSidebarLinks role={currentUser?.role} />
          {canChangePriceMode && (
            <div className="mt-3">
              <label htmlFor="desktop-price-mode" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-emerald-200">Price mode</label>
              <PriceModeSelector id="desktop-price-mode" />
            </div>
          )}
        </div>

        <div className="mt-3 shrink-0 rounded-xl border border-emerald-400/30 bg-emerald-950/20 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-100/70">Signed in as</p>
          <p className="mt-1 text-sm font-semibold text-white">{signedInLabel}</p>
          <button onClick={logout} className="btn-danger mt-3 w-full justify-center">
            Logout
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="no-print border-b border-emerald-100 bg-white px-4 py-3 md:hidden">
          <Link href="/dashboard" className="block w-44 max-w-[65vw]">
            <img
              src="/icons/greencross-pill-logo-sm.png"
              alt="Green Cross Drug Store"
              width={176}
              height={69}
              className="block h-auto w-full max-w-[176px] object-contain"
            />
          </Link>
          <MobileTopLinks role={currentUser?.role} />
        </header>

        <main className="mx-auto w-full max-w-7xl px-3 py-4 sm:px-4 sm:py-5 md:px-5">
          <div className="no-print mb-4 rounded-xl border border-emerald-100 bg-white px-4 py-3 shadow-sm md:hidden">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700">Signed in as</p>
                <p className="text-sm font-semibold text-slate-900">{signedInLabel}</p>
              </div>
              <button onClick={logout} className="btn-danger">
                Logout
              </button>
            </div>
            {canChangePriceMode && (
              <div className="mt-3 border-t border-emerald-100 pt-3">
                <label htmlFor="mobile-price-mode" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-emerald-700">Price mode</label>
                <PriceModeSelector id="mobile-price-mode" className="border-emerald-300 bg-white text-emerald-900" />
              </div>
            )}
          </div>
          {children}
        </main>
      </div>
    </div>
  )
}

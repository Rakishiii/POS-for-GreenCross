'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { NavLinks } from './SidebarLinks'
import { usePriceMode, type PriceMode } from '@/lib/pricing'
import { roleAtLeast } from '@/lib/roles'

/** Product editing and the audit log are for Pharmacist and up; cashiers use Inventory to look up stock. */
const PAGE_MIN_ROLES: Array<[string, string]> = [
  ['/medicines', 'Pharmacist'],
  ['/audit', 'Pharmacist'],
]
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
      className={`select-price-mode ${className}`}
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

    // Pages a role can't use send it back to the dashboard (the APIs refuse them too).
    const pageMinRole = PAGE_MIN_ROLES.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))?.[1]
    if (currentUser && pageMinRole && !roleAtLeast(currentUser.role, pageMinRole)) {
      router.replace('/dashboard')
      return
    }

    if (!authPage && !currentUser) {
      router.replace('/login')
    } else if (authPage && currentUser && serverChecked) {
      router.replace('/dashboard')
    }
  }, [authPage, currentUser, pathname, router, serverChecked])

  // Print reports are checked on the server, so they can render before the local session loads.
  if (bareLayout) {
    return <>{children}</>
  }

  if (currentUser === undefined) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4 text-sm text-slate-600" role="status">
        Checking your login...
      </div>
    )
  }

  if (authPage) {
    return <>{children}</>
  }

  return (
    <div className="min-h-screen md:flex">
      <aside className="no-print hidden w-60 shrink-0 bg-ink text-white md:sticky md:top-0 md:flex md:h-[100dvh] md:flex-col">
        <SidebarBody user={currentUser} canChangePriceMode={canChangePriceMode} onLogout={logout} />
      </aside>

      <div className="min-w-0 flex-1">
        <MobileHeader user={currentUser} canChangePriceMode={canChangePriceMode} onLogout={logout} />
        <main className="mx-auto w-full max-w-7xl px-3 py-4 sm:px-5 sm:py-6">{children}</main>
      </div>
    </div>
  )
}

type ShellProps = { user: SessionUser | null; canChangePriceMode: boolean; onLogout: () => void; onNavigate?: () => void }

function SidebarBody({ user, canChangePriceMode, onLogout, onNavigate }: ShellProps) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <Link href="/dashboard" onClick={onNavigate} className="block shrink-0 px-5 pb-4 pt-5">
        <img
          src="/icons/greencross-pill-logo-sm.png"
          alt="Green Cross Drug Store, go to dashboard"
          width={190}
          height={76}
          className="h-auto w-[170px]"
        />
      </Link>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        <NavLinks role={user?.role} onNavigate={onNavigate} />
      </div>

      <div className="shrink-0 space-y-3 border-t border-white/10 px-5 py-4">
        {canChangePriceMode && (
          <label className="block text-xs font-bold text-brand-200/80">
            Prices shown
            <PriceModeSelector id={onNavigate ? 'mobile-price-mode' : 'desktop-price-mode'} className="mt-1" />
          </label>
        )}
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{user?.name}</p>
            <p className="text-xs text-brand-100/70">{user?.role}</p>
          </div>
          <button onClick={onLogout} className="shrink-0 rounded px-2 py-1 text-sm font-bold text-brand-100 underline-offset-4 hover:bg-white/10 hover:text-white hover:underline">
            Log out
          </button>
        </div>
      </div>
    </div>
  )
}

function MobileHeader(props: ShellProps) {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()

  // Close the menu after navigating, and let Escape close it.
  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open])

  return (
    <>
      <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-3 bg-ink px-3 text-white md:hidden">
        <Link href="/dashboard" className="shrink-0">
          <img src="/icons/greencross-pill-logo-sm.png" alt="Green Cross Drug Store, go to dashboard" width={100} height={40} className="h-9 w-auto" />
        </Link>
        <button
          onClick={() => setOpen(true)}
          aria-expanded={open}
          aria-controls="mobile-menu"
          className="shrink-0 rounded-md border border-white/25 px-3 py-1.5 text-sm font-bold hover:bg-white/10"
        >
          Menu
        </button>
      </header>

      {open && (
        <div className="no-print fixed inset-0 z-40 md:hidden" id="mobile-menu" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-black/40" aria-label="Close menu" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 right-0 flex w-[min(20rem,88vw)] flex-col bg-ink text-white">
            <div className="flex justify-end px-3 pt-3">
              <button onClick={() => setOpen(false)} className="rounded-md px-3 py-1.5 text-sm font-bold hover:bg-white/10">
                Close
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <SidebarBody {...props} onNavigate={() => setOpen(false)} />
            </div>
          </div>
        </div>
      )}
    </>
  )
}

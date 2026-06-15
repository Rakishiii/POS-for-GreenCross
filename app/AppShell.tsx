'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { DesktopSidebarLinks, MobileTopLinks } from './SidebarLinks'
import { usePriceMode } from '@/lib/pricing'
import { clearStoredUser, getStoredUser, type SessionUser } from '@/lib/session'

const AUTH_PATHS = ['/login', '/signup']

function isAuthPath(pathname: string) {
  return AUTH_PATHS.includes(pathname)
}

function PriceModeSelector({ id, className = '' }: { id: string; className?: string }) {
  const [mode, setMode] = usePriceMode()

  return (
    <select
      id={id}
      name="price_mode"
      value={mode}
      onChange={(e) => setMode(e.target.value as any)}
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
  const [sessionInitialized, setSessionInitialized] = useState(false)
  const [priceMode, setPriceMode] = usePriceMode()

  const authPage = useMemo(() => isAuthPath(pathname), [pathname])
  const canChangePriceMode = currentUser ? ['Admin', 'Manager'].includes(currentUser.role) : false

  // First effect: initialize session from localStorage (runs once)
  useEffect(() => {
    const storedUser = getStoredUser()
    setCurrentUser(storedUser)
    setSessionInitialized(true)

    const onStorage = () => {
      setCurrentUser(getStoredUser())
    }
    const onFocus = () => {
      setCurrentUser(getStoredUser())
    }

    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', onFocus)

    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', onFocus)
    }
  }, [])

  useEffect(() => {
    const shouldClearRuntimeCaches =
      window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'

    if (!shouldClearRuntimeCaches) return

    const cleanup = async () => {
      try {
        const cleanupFlag = 'pharmacy-pos-runtime-cleaned-v2'
        if (sessionStorage.getItem(cleanupFlag)) return

        const registrations = await navigator.serviceWorker.getRegistrations()
        await Promise.all(registrations.map((registration) => registration.unregister()))

        if ('caches' in window) {
          const cacheNames = await caches.keys()
          await Promise.all(cacheNames.map((cacheName) => caches.delete(cacheName)))
        }

        sessionStorage.setItem(cleanupFlag, 'true')
        window.location.reload()
      } catch (error) {
        console.error('Failed to clear stale runtime caches:', error)
      }
    }

    void cleanup()
  }, [])

  useEffect(() => {
    if (!currentUser) return

    if (!canChangePriceMode && priceMode !== 'srp') {
      setPriceMode('srp')
    }
  }, [canChangePriceMode, currentUser, priceMode, setPriceMode])

  // Second effect: handle redirects (only after session is initialized)
  useEffect(() => {
    if (!sessionInitialized) return

    // Small delay to ensure state is fully settled and localStorage is synced
    const timeoutId = setTimeout(() => {
      if (authPage && currentUser) {
        // On auth page with user → go to dashboard
        router.replace('/dashboard')
        return
      }

      if (!authPage && !currentUser) {
        // On protected page without user → go to login
        router.replace('/login')
      }
    }, 100)

    return () => clearTimeout(timeoutId)
  }, [sessionInitialized, authPage, currentUser, router])

  if (!sessionInitialized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top,_rgba(16,185,129,0.12),_transparent_38%),linear-gradient(180deg,_#f8fffb_0%,_#edfdf4_100%)] px-4">
        <div className="rounded-2xl border border-emerald-100 bg-white px-5 py-4 text-sm font-medium text-emerald-900 shadow-sm">
          Loading session...
        </div>
      </div>
    )
  }

  if (authPage) {
    return <>{children}</>
  }

  return (
    <div className="min-h-screen md:flex">
      <aside className="hidden w-64 border-r border-emerald-700/60 bg-gradient-to-b from-emerald-800 via-emerald-700 to-green-700 p-4 text-white md:flex md:flex-col md:sticky md:top-0 md:h-screen">
        <Link href="/dashboard" className="flex items-center justify-center px-2 py-2">
          <img
            src="/icons/greencross-pill-logo.png"
            alt="Green Cross Drug Store"
            width={220}
            height={86}
            className="h-auto max-h-20 w-full object-contain"
            style={{ display: 'block', width: '100%', maxWidth: '220px', height: 'auto', objectFit: 'contain' }}
          />
        </Link>

        <div className="mt-5">
          <DesktopSidebarLinks currentUser={currentUser} />
          {canChangePriceMode && (
            <div className="mt-4">
              <label htmlFor="desktop-price-mode" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-emerald-200">Price mode</label>
              <PriceModeSelector id="desktop-price-mode" />
            </div>
          )}
        </div>

        <div className="mt-auto rounded-xl border border-emerald-400/30 bg-emerald-950/20 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-100/70">
            Signed in as
          </p>
          <p className="mt-1 text-sm font-semibold text-white">
            {currentUser ? `${currentUser.name} · ${currentUser.role}` : 'Loading...'}
          </p>
          <button
            onClick={() => {
              clearStoredUser()
              setCurrentUser(null)
              router.replace('/login')
            }}
            className="btn-danger mt-3 w-full justify-center"
          >
            Logout
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="border-b border-emerald-100 bg-white/90 px-4 py-3 backdrop-blur md:hidden">
          <Link href="/dashboard" className="block w-44 max-w-[65vw]">
            <img
              src="/icons/greencross-pill-logo.png"
              alt="Green Cross Drug Store"
              width={176}
              height={69}
              className="h-auto w-full object-contain"
              style={{ display: 'block', width: '100%', maxWidth: '176px', height: 'auto', objectFit: 'contain' }}
            />
          </Link>
          <MobileTopLinks currentUser={currentUser} />
        </header>

        <main className="mx-auto w-full max-w-7xl px-3 py-4 sm:px-4 sm:py-5 md:px-5">
          <div className="mb-4 rounded-xl border border-emerald-100 bg-white px-4 py-3 shadow-sm md:hidden">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700">
                  Signed in as
                </p>
                <p className="text-sm font-semibold text-slate-900">
                  {currentUser ? `${currentUser.name} · ${currentUser.role}` : 'Loading...'}
                </p>
              </div>
              <button
                onClick={() => {
                  clearStoredUser()
                  setCurrentUser(null)
                  router.replace('/login')
                }}
                className="btn-danger"
              >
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

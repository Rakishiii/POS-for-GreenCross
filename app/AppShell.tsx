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

function PriceModeSelector() {
  const [mode, setMode] = usePriceMode()

  return (
    <select
      value={mode}
      onChange={(e) => setMode(e.target.value as any)}
      className="select-price-mode mt-1"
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

  const authPage = useMemo(() => isAuthPath(pathname), [pathname])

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
        const registrations = await navigator.serviceWorker.getRegistrations()
        await Promise.all(registrations.map((registration) => registration.unregister()))

        if ('caches' in window) {
          const cacheNames = await caches.keys()
          await Promise.all(cacheNames.map((cacheName) => caches.delete(cacheName)))
        }

        const cleanupFlag = 'pharmacy-pos-runtime-cleaned'
        if (!sessionStorage.getItem(cleanupFlag)) {
          sessionStorage.setItem(cleanupFlag, 'true')
          window.location.reload()
        }
      } catch (error) {
        console.error('Failed to clear stale runtime caches:', error)
      }
    }

    void cleanup()
  }, [])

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
        <Link href="/dashboard" className="rounded-xl border border-emerald-400/40 bg-emerald-900/30 px-3 py-3 flex items-center gap-3">
          <img src="/icons/icon.svg" alt="Green Cross" className="h-10 w-10 rounded object-contain" />
          <div className="leading-tight">
            <p className="text-[11px] uppercase tracking-[0.18em] text-emerald-100/80">Green Cross</p>
            <p className="mt-1 text-lg font-semibold">Pharmacy POS</p>
          </div>
        </Link>

        <div className="mt-5">
          <DesktopSidebarLinks currentUser={currentUser} />
          {currentUser && currentUser.role === 'Admin' && (
            <div className="mt-4">
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-emerald-200">Price mode</label>
              <PriceModeSelector />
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
          <Link href="/dashboard" className="text-sm font-semibold tracking-tight text-emerald-900">
            GreenCross Pharmacy
          </Link>
          <MobileTopLinks currentUser={currentUser} />
        </header>

        <main className="mx-auto w-full max-w-7xl px-3 py-4 sm:px-4 sm:py-5 md:px-5">
          <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-100 bg-white px-4 py-3 shadow-sm md:hidden">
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
          {children}
        </main>
      </div>
    </div>
  )
}

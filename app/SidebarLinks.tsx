'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const navItems = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/pos', label: 'Point of Sale' },
  { href: '/medicines', label: 'Medicines' },
  { href: '/sales', label: 'Sales' },
  { href: '/audit', label: 'Audit' },
]

function isActive(pathname: string, href: string) {
  if (href === '/') return pathname === '/'
  return pathname === href || pathname.startsWith(`${href}/`)
}

export function DesktopSidebarLinks() {
  const pathname = usePathname()

  return (
    <div className="space-y-1">
      {navItems.map((item) => {
        const active = isActive(pathname, item.href)

        return (
          <Link
            key={item.href}
            href={item.href}
            className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
              active
                ? 'bg-white text-emerald-800 shadow-sm'
                : 'text-emerald-50 hover:bg-emerald-700/55 hover:text-white'
            }`}
          >
            <span>{item.label}</span>
            {active && <span className="h-2 w-2 rounded-full bg-emerald-500" />}
          </Link>
        )
      })}
    </div>
  )
}

export function MobileTopLinks() {
  const pathname = usePathname()

  return (
    <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
      {navItems.map((item) => {
        const active = isActive(pathname, item.href)

        return (
          <Link
            key={item.href}
            href={item.href}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              active
                ? 'bg-emerald-600 text-white'
                : 'bg-white text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-50'
            }`}
          >
            {item.label}
          </Link>
        )
      })}
    </div>
  )
}

'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const navItems = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/pos', label: 'Point of Sale' },
  { href: '/inventory', label: 'Inventory' },
  { href: '/medicines', label: 'Products' },
  { href: '/promotions', label: 'Promotions', minRole: 'Admin' },
  { href: '/suppliers', label: 'Suppliers', minRole: 'Admin' },
  { href: '/sales', label: 'Sales' },
  { href: '/reports', label: 'Reports', minRole: 'Manager' },
  { href: '/shift-close', label: 'Shift Close', minRole: 'Manager' },
  { href: '/stock-adjustments', label: 'Stock Adjustment', minRole: 'Manager' },
  { href: '/audit', label: 'Audit' },
  { href: '/accounts', label: 'Accounts', minRole: 'Admin' },
  { href: '/backups', label: 'Backups', minRole: 'Admin' },
]

const roleOrder: Record<string, number> = {
  Cashier: 1,
  Pharmacist: 2,
  Manager: 3,
  Admin: 4,
}

function isActive(pathname: string, href: string) {
  if (href === '/') return pathname === '/'
  return pathname === href || pathname.startsWith(`${href}/`)
}

export function DesktopSidebarLinks({ currentUser }: { currentUser?: any }) {
  const pathname = usePathname()

  const visibleItems = navItems.filter(item => {
    if (!item.minRole) return true
    return (roleOrder[currentUser?.role || ''] || 0) >= roleOrder[item.minRole]
  })

  return (
    <div className="space-y-0.5">
      {visibleItems.map((item) => {
        const active = isActive(pathname, item.href)

        return (
          <Link
            key={item.href}
            href={item.href}
            className={`flex items-center justify-between rounded-lg px-3 py-1.5 text-sm font-medium leading-tight transition ${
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

export function MobileTopLinks({ currentUser }: { currentUser?: any }) {
  const pathname = usePathname()

  const visibleItems = navItems.filter(item => {
    if (!item.minRole) return true
    return (roleOrder[currentUser?.role || ''] || 0) >= roleOrder[item.minRole]
  })

  return (
    <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
      {visibleItems.map((item) => {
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

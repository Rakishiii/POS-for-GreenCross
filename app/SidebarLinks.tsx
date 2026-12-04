'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { roleAtLeast } from '@/lib/roles'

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

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`)
}

function useVisibleItems(role: string | undefined) {
  const pathname = usePathname()
  return navItems
    .filter((item) => !item.minRole || roleAtLeast(role, item.minRole))
    .map((item) => ({ ...item, active: isActive(pathname, item.href) }))
}

export function DesktopSidebarLinks({ role }: { role?: string }) {
  const items = useVisibleItems(role)

  return (
    <nav className="space-y-0.5">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.active ? 'page' : undefined}
          className={`flex items-center justify-between rounded-lg px-3 py-1.5 text-sm font-medium leading-tight transition ${
            item.active ? 'bg-white text-emerald-800 shadow-sm' : 'text-emerald-50 hover:bg-emerald-700/55 hover:text-white'
          }`}
        >
          <span>{item.label}</span>
          {item.active && <span className="h-2 w-2 rounded-full bg-emerald-500" />}
        </Link>
      ))}
    </nav>
  )
}

export function MobileTopLinks({ role }: { role?: string }) {
  const items = useVisibleItems(role)

  return (
    <nav className="mt-3 flex gap-2 overflow-x-auto pb-1">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.active ? 'page' : undefined}
          className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition ${
            item.active ? 'bg-emerald-600 text-white' : 'bg-white text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-50'
          }`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  )
}

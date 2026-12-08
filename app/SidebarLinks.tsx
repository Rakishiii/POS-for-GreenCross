'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { roleAtLeast } from '@/lib/roles'

type NavItem = { href: string; label: string; minRole?: string }

// Grouped by the job staff are doing, so the list scans quickly.
const navGroups: Array<{ label: string | null; items: NavItem[] }> = [
  { label: null, items: [{ href: '/dashboard', label: 'Dashboard' }] },
  {
    label: 'Selling',
    items: [
      { href: '/pos', label: 'Point of Sale' },
      { href: '/sales', label: 'Sales history' },
      { href: '/shift-close', label: 'Shift close', minRole: 'Manager' },
    ],
  },
  {
    label: 'Stock',
    items: [
      { href: '/inventory', label: 'Inventory' },
      { href: '/medicines', label: 'Products', minRole: 'Pharmacist' },
      { href: '/stock-adjustments', label: 'Stock adjustment', minRole: 'Manager' },
      { href: '/promotions', label: 'Promotions', minRole: 'Admin' },
      { href: '/suppliers', label: 'Suppliers', minRole: 'Admin' },
    ],
  },
  {
    label: 'Records',
    items: [
      { href: '/reports', label: 'Monthly report', minRole: 'Manager' },
      { href: '/audit', label: 'Audit log', minRole: 'Pharmacist' },
    ],
  },
  {
    label: 'Admin',
    items: [
      { href: '/accounts', label: 'Accounts', minRole: 'Admin' },
      { href: '/backups', label: 'Backups', minRole: 'Admin' },
    ],
  },
]

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`)
}

export function NavLinks({ role, onNavigate }: { role?: string; onNavigate?: () => void }) {
  const pathname = usePathname()

  return (
    <nav aria-label="Main" className="space-y-4">
      {navGroups.map((group) => {
        const items = group.items.filter((item) => !item.minRole || roleAtLeast(role, item.minRole))
        if (items.length === 0) return null

        return (
          <div key={group.label ?? 'home'}>
            {group.label && <p className="mb-1 px-3 text-xs font-bold text-brand-200/80">{group.label}</p>}
            <ul className="space-y-px">
              {items.map((item) => {
                const active = isActive(pathname, item.href)
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={`block rounded-md border-l-[3px] px-3 py-1.5 text-[0.95rem] transition-colors ${
                        active
                          ? 'border-brand-300 bg-white/10 font-bold text-white'
                          : 'border-transparent text-brand-50/85 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      {item.label}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </nav>
  )
}

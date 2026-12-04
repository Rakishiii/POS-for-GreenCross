'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { getStoredUser, type SessionUser } from '@/lib/session'
import { formatDate } from '@/lib/format'
import ConfirmModal from '@/app/components/ConfirmModal'
import PrintButton from '@/app/components/PrintButton'

interface User {
  id: number
  email: string
  name: string
  role: string
  is_active: boolean
  created_at: string
}

const ROLE_BADGE: Record<string, string> = {
  Admin: 'bg-red-100 text-red-800',
  Manager: 'bg-blue-100 text-blue-800',
  Pharmacist: 'bg-emerald-100 text-emerald-800',
  Cashier: 'bg-slate-100 text-slate-700',
}

function RoleBadge({ role }: { role: string }) {
  return <span className={`badge-status ${ROLE_BADGE[role] ?? ROLE_BADGE.Cashier}`}>{role}</span>
}

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span className={`badge-status ${active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
      {active ? 'Active' : 'Inactive'}
    </span>
  )
}

export default function AccountsPage() {
  const router = useRouter()
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null)
  const [pendingDeactivate, setPendingDeactivate] = useState<User | null>(null)
  const [deactivating, setDeactivating] = useState(false)

  useEffect(() => {
    const user = getStoredUser()
    setCurrentUser(user)

    if (!user || user.role !== 'Admin') {
      router.push('/dashboard')
      return
    }

    void (async () => {
      try {
        const response = await fetch('/api/auth/users', { cache: 'no-store' })
        if (!response.ok) throw new Error('Failed to fetch users')
        setUsers(await response.json())
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to fetch users')
      } finally {
        setLoading(false)
      }
    })()
  }, [router])

  const deactivate = async () => {
    if (!pendingDeactivate) return
    setDeactivating(true)
    try {
      const response = await fetch(`/api/auth/users/${pendingDeactivate.id}`, { method: 'DELETE' })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || 'Failed to deactivate user')
      }
      setUsers((current) => current.map((u) => (u.id === pendingDeactivate.id ? { ...u, is_active: false } : u)))
      setPendingDeactivate(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to deactivate user')
    } finally {
      setDeactivating(false)
    }
  }

  if (!currentUser || currentUser.role !== 'Admin') return null
  if (loading) return <div className="py-8 text-center text-sm text-slate-500">Loading accounts...</div>

  const canDeactivate = (user: User) => user.is_active && user.id !== currentUser.id

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Accounts</h1>
          <p className="mt-1 text-sm text-slate-600">Staff logins and their access level</p>
        </div>
        <div className="flex gap-2">
          <PrintButton label="Print" />
          <Link href="/accounts/create" className="btn-primary no-print">
            + Create Account
          </Link>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</div>
      )}

      {users.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500">No accounts found.</div>
      ) : (
        <div className="card overflow-hidden">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-2">Name</th>
                  <th className="px-4 py-2">Email</th>
                  <th className="px-4 py-2">Role</th>
                  <th className="px-4 py-2">Status</th>
                  <th className="px-4 py-2">Created</th>
                  <th className="no-print px-4 py-2 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {users.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-medium text-slate-900">{user.name}</td>
                    <td className="px-4 py-2 text-slate-600">{user.email}</td>
                    <td className="px-4 py-2"><RoleBadge role={user.role} /></td>
                    <td className="px-4 py-2"><StatusBadge active={user.is_active} /></td>
                    <td className="px-4 py-2 text-slate-600">{formatDate(user.created_at)}</td>
                    <td className="no-print px-4 py-2 text-center">
                      <button
                        onClick={() => setPendingDeactivate(user)}
                        disabled={!canDeactivate(user)}
                        className="btn-danger px-3 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-40"
                        title={user.id === currentUser.id ? 'You cannot deactivate your own account' : undefined}
                      >
                        Deactivate
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-slate-200 md:hidden">
            {users.map((user) => (
              <div key={user.id} className="p-4">
                <p className="font-semibold text-slate-900">{user.name}</p>
                <p className="text-sm text-slate-600">{user.email}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <RoleBadge role={user.role} />
                  <StatusBadge active={user.is_active} />
                </div>
                <p className="mt-2 text-xs text-slate-500">Created {formatDate(user.created_at)}</p>
                {canDeactivate(user) && (
                  <button onClick={() => setPendingDeactivate(user)} className="btn-danger no-print mt-3 w-full">
                    Deactivate account
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmModal
        open={pendingDeactivate !== null}
        title="Deactivate account"
        message={`${pendingDeactivate?.name ?? 'This account'} will no longer be able to log in. The account is kept for sales history.`}
        confirmLabel="Deactivate"
        tone="danger"
        loading={deactivating}
        onConfirm={deactivate}
        onClose={() => setPendingDeactivate(null)}
      />
    </div>
  )
}

'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { getStoredUser, type SessionUser } from '@/lib/session'
import { formatDate } from '@/lib/format'
import { ROLES } from '@/lib/roles'
import ConfirmModal from '@/app/components/ConfirmModal'
import PrintButton from '@/app/components/PrintButton'

interface User {
  id: number
  email: string
  name: string
  role: string
  is_active: boolean
  locked_until: string | null
  created_at: string
}

type PendingAction =
  | { kind: 'deactivate'; user: User }
  | { kind: 'reactivate'; user: User }
  | { kind: 'role'; user: User; role: string }

const ROLE_BADGE: Record<string, string> = {
  Admin: 'bg-red-100 text-red-800',
  Manager: 'bg-blue-100 text-blue-800',
  Pharmacist: 'bg-emerald-100 text-emerald-800',
  Cashier: 'bg-slate-100 text-slate-700',
}

function isLocked(user: User) {
  return Boolean(user.locked_until && new Date(user.locked_until) > new Date())
}

function StatusBadge({ user }: { user: User }) {
  if (!user.is_active) return <span className="badge-status bg-red-100 text-red-700">Inactive</span>
  if (isLocked(user)) return <span className="badge-status bg-amber-100 text-amber-800">Locked</span>
  return <span className="badge-status bg-green-100 text-green-700">Active</span>
}

export default function AccountsPage() {
  const router = useRouter()
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null)
  const [pending, setPending] = useState<PendingAction | null>(null)
  const [busy, setBusy] = useState(false)
  const [passwordUser, setPasswordUser] = useState<User | null>(null)
  const [newPassword, setNewPassword] = useState('')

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

  const replaceUser = (updated: Partial<User> & { id: number }) =>
    setUsers((current) => current.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)))

  const send = async (user: User, init: RequestInit, successText: string, patch?: Partial<User>) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch(`/api/auth/users/${user.id}`, {
        ...init,
        headers: { 'Content-Type': 'application/json' },
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Failed to update account')
      replaceUser(patch ? { id: user.id, ...patch } : data)
      setNotice(successText)
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update account')
      return false
    } finally {
      setBusy(false)
    }
  }

  const runPending = async () => {
    if (!pending) return
    const { user } = pending
    if (pending.kind === 'deactivate') {
      await send(user, { method: 'DELETE' }, `${user.name} can no longer log in.`, { is_active: false })
    } else if (pending.kind === 'reactivate') {
      await send(user, { method: 'PATCH', body: JSON.stringify({ action: 'reactivate' }) }, `${user.name} can log in again.`)
    } else {
      await send(
        user,
        { method: 'PATCH', body: JSON.stringify({ action: 'role', role: pending.role }) },
        `${user.name} is now ${pending.role}. The change applies on their next page load.`
      )
    }
    setPending(null)
  }

  const unlock = (user: User) =>
    send(user, { method: 'PATCH', body: JSON.stringify({ action: 'unlock' }) }, `${user.name} is unlocked.`)

  const savePassword = async () => {
    if (!passwordUser) return
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }
    const ok = await send(
      passwordUser,
      { method: 'PATCH', body: JSON.stringify({ action: 'password', password: newPassword }) },
      `New password saved for ${passwordUser.name}. Tell them to use it on their next login.`
    )
    if (ok) {
      setPasswordUser(null)
      setNewPassword('')
    }
  }

  if (!currentUser || currentUser.role !== 'Admin') return null
  if (loading) return <div className="py-8 text-center text-sm text-slate-500">Loading accounts...</div>

  const isSelf = (user: User) => user.id === currentUser.id

  const roleControl = (user: User) =>
    isSelf(user) || !user.is_active ? (
      <span className={`badge-status ${ROLE_BADGE[user.role] ?? ROLE_BADGE.Cashier}`}>{user.role}</span>
    ) : (
      <select
        value={user.role}
        disabled={busy}
        onChange={(event) => setPending({ kind: 'role', user, role: event.target.value })}
        className="input-field w-auto py-1 text-xs"
        aria-label={`Role for ${user.name}`}
      >
        {ROLES.map((role) => (
          <option key={role} value={role}>
            {role}
          </option>
        ))}
      </select>
    )

  const actions = (user: User) => (
    <div className="no-print flex flex-wrap gap-1.5">
      {user.is_active && (
        <button onClick={() => setPasswordUser(user)} disabled={busy} className="btn-secondary px-2.5 py-1 text-xs">
          Reset password
        </button>
      )}
      {user.is_active && isLocked(user) && (
        <button onClick={() => unlock(user)} disabled={busy} className="btn-secondary px-2.5 py-1 text-xs">
          Unlock
        </button>
      )}
      {user.is_active && !isSelf(user) && (
        <button onClick={() => setPending({ kind: 'deactivate', user })} disabled={busy} className="btn-danger px-2.5 py-1 text-xs">
          Deactivate
        </button>
      )}
      {!user.is_active && (
        <button onClick={() => setPending({ kind: 'reactivate', user })} disabled={busy} className="btn-primary px-2.5 py-1 text-xs">
          Reactivate
        </button>
      )}
    </div>
  )

  const confirmText = (() => {
    if (!pending) return { title: '', message: '', label: '' }
    if (pending.kind === 'deactivate')
      return {
        title: 'Deactivate account',
        message: `${pending.user.name} will no longer be able to log in. The account is kept for sales history.`,
        label: 'Deactivate',
      }
    if (pending.kind === 'reactivate')
      return { title: 'Reactivate account', message: `${pending.user.name} will be able to log in again.`, label: 'Reactivate' }
    return {
      title: 'Change role',
      message: `Change ${pending.user.name} from ${pending.user.role} to ${pending.role}?`,
      label: 'Change role',
    }
  })()

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Accounts</h1>
          <p className="mt-1 text-sm text-slate-600">Staff logins, their access level, and password resets</p>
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
      {notice && (
        <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {notice}
        </div>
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
                  <th className="no-print px-4 py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {users.map((user) => (
                  <tr key={user.id} className={user.is_active ? 'hover:bg-slate-50' : 'bg-slate-50 text-slate-500'}>
                    <td className="px-4 py-2 font-medium text-slate-900">
                      {user.name}
                      {isSelf(user) && <span className="ml-1 text-xs font-normal text-slate-500">(you)</span>}
                    </td>
                    <td className="px-4 py-2 text-slate-600">{user.email}</td>
                    <td className="px-4 py-2">{roleControl(user)}</td>
                    <td className="px-4 py-2">
                      <StatusBadge user={user} />
                    </td>
                    <td className="px-4 py-2 text-slate-600">{formatDate(user.created_at)}</td>
                    <td className="px-4 py-2">{actions(user)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-slate-200 md:hidden">
            {users.map((user) => (
              <div key={user.id} className="space-y-2 p-4">
                <div>
                  <p className="font-semibold text-slate-900">
                    {user.name}
                    {isSelf(user) && <span className="ml-1 text-xs font-normal text-slate-500">(you)</span>}
                  </p>
                  <p className="text-sm text-slate-600">{user.email}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {roleControl(user)}
                  <StatusBadge user={user} />
                </div>
                <p className="text-xs text-slate-500">Created {formatDate(user.created_at)}</p>
                {actions(user)}
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmModal
        open={pending !== null}
        title={confirmText.title}
        message={confirmText.message}
        confirmLabel={confirmText.label}
        tone={pending?.kind === 'deactivate' ? 'danger' : 'primary'}
        loading={busy}
        onConfirm={runPending}
        onClose={() => setPending(null)}
      />

      {passwordUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true">
          <form
            className="card w-full max-w-sm space-y-4 p-5"
            onSubmit={(event) => {
              event.preventDefault()
              void savePassword()
            }}
          >
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Reset password</h2>
              <p className="mt-1 text-sm text-slate-600">Set a new password for {passwordUser.name}. This also unlocks the account.</p>
            </div>
            <label className="block text-sm font-semibold text-slate-700">
              New password
              <input
                type="text"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                className="input-field mt-1"
                placeholder="Minimum 6 characters"
                autoComplete="off"
                autoFocus
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setPasswordUser(null)
                  setNewPassword('')
                }}
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? 'Saving...' : 'Save password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

'use client'

import { useEffect, useState } from 'react'

interface AuditLog {
  id: number
  medicine_id: number | null
  medicine_name: string
  action: string
  user_type: string
  changes: string
  timestamp: string
}

export default function AuditLogPage() {
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'ALL' | 'EDIT' | 'DELETE'>('ALL')
  const [isBoss, setIsBoss] = useState(false)
  const [bossPassword, setBossPassword] = useState('')

  useEffect(() => {
    fetchLogs()
  }, [])

  async function fetchLogs() {
    try {
      const response = await fetch('/api/audit-logs')
      const data = await response.json()
      setLogs(data)
    } catch (error) {
      console.error('Error fetching logs:', error)
    } finally {
      setLoading(false)
    }
  }

  function handleBossLogin() {
    if (!bossPassword) {
      alert('Enter boss password')
      return
    }
    if (bossPassword !== 'boss123') {
      alert('Wrong password')
      setBossPassword('')
      return
    }
    setIsBoss(true)
    setBossPassword('')
  }

  function handleBossLogout() {
    setIsBoss(false)
  }

  async function deleteLog(id: number) {
    if (!isBoss) {
      alert('Boss access required')
      return
    }
    if (!confirm('Delete this audit log?')) return

    try {
      const response = await fetch(`/api/audit-logs/${id}`, { method: 'DELETE' })
      if (response.ok) {
        setLogs(logs.filter((log) => log.id !== id))
      } else {
        alert('Failed to delete log')
      }
    } catch (error) {
      console.error('Error deleting log:', error)
    }
  }

  async function clearAllLogs() {
    if (!isBoss) {
      alert('Boss access required')
      return
    }
    if (!confirm('Delete all audit logs? This cannot be undone.')) return

    try {
      const response = await fetch('/api/audit-logs', { method: 'DELETE' })
      if (response.ok) {
        setLogs([])
      } else {
        alert('Failed to clear logs')
      }
    } catch (error) {
      console.error('Error clearing logs:', error)
    }
  }

  const filteredLogs = filter === 'ALL' ? logs : logs.filter((log) => log.action === filter)

  function formatChangeLabel(key: string) {
    return key
      .replace(/_/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  }

  function renderChanges(changesJson: string) {
    try {
      const changes = JSON.parse(changesJson)

      if (changes.deleted_medicine) {
        const med = changes.deleted_medicine
        return (
          <div className="mt-1 text-xs text-slate-600">
            <div className="font-semibold text-red-700">Deleted medicine details</div>
            <div>Generic: {med.generic_name}</div>
            <div>Form: {med.dosage_form}, Strength: {med.strength}</div>
            <div>Price: {med.selling_price}, Stock: {med.quantity_in_stock}</div>
          </div>
        )
      }

      return (
        <div className="mt-1 space-y-1 text-xs text-slate-600">
          {Object.entries(changes).map(([key, value]: [string, any]) => (
            <div key={key}>
              <span className="font-semibold">{formatChangeLabel(key)}:</span>{' '}
              {value && typeof value === 'object' && 'old' in value && 'new' in value ? (
                <>
                  <span className="text-red-600">{String(value.old)}</span>{' '}
                  <span className="text-slate-500">-&gt;</span>{' '}
                  <span className="text-green-700">{String(value.new)}</span>
                </>
              ) : (
                <span>{String(value)}</span>
              )}
            </div>
          ))}
        </div>
      )
    } catch {
      return <div className="text-xs text-slate-500">Unable to parse changes</div>
    }
  }

  if (loading) return <div className="py-8 text-center text-sm text-slate-500">Loading logs...</div>

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-2xl font-semibold text-slate-900">Audit Log</h1>
        <p className="mt-1 text-sm text-slate-600">Track medicine and sales changes over time</p>
      </div>

      {!isBoss ? (
        <div className="card mb-4 border-emerald-200/80 bg-gradient-to-r from-white to-emerald-50/80 p-3.5 sm:p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700">
                Restricted Actions
              </p>
              <p className="mt-1 text-sm font-medium text-slate-700">
                Boss access is required for deleting logs.
              </p>
            </div>

            <div className="flex w-full max-w-md gap-2">
              <input
                type="password"
                placeholder="Boss password"
                value={bossPassword}
                onChange={(e) => setBossPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleBossLogin()}
                className="input-field flex-1 bg-white/95"
              />
              <button onClick={handleBossLogin} className="btn-primary min-w-[88px]">
                Login
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="card mb-4 flex flex-wrap items-center justify-between gap-2 border-emerald-200 bg-emerald-50/60 p-3">
          <p className="text-sm font-semibold text-emerald-900">Boss mode enabled</p>
          <div className="flex gap-2">
            <button onClick={clearAllLogs} className="btn-secondary">
              Clear All
            </button>
            <button onClick={handleBossLogout} className="btn-danger">
              Logout
            </button>
          </div>
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        <button
          onClick={() => setFilter('ALL')}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${
            filter === 'ALL' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          All ({logs.length})
        </button>
        <button
          onClick={() => setFilter('EDIT')}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${
            filter === 'EDIT' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          Edits ({logs.filter((log) => log.action === 'EDIT').length})
        </button>
        <button
          onClick={() => setFilter('DELETE')}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${
            filter === 'DELETE' ? 'bg-red-600 text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          Deletions ({logs.filter((log) => log.action === 'DELETE').length})
        </button>
      </div>

      {filteredLogs.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500">No audit logs yet.</div>
      ) : (
        <div className="space-y-2">
          {filteredLogs.map((log) => (
            <div key={log.id} className="card p-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                        log.action === 'DELETE' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'
                      }`}
                    >
                      {log.action}
                    </span>
                    <span className="text-sm font-semibold text-slate-900">{log.medicine_name}</span>
                    <span className="text-xs text-slate-500">by {log.user_type}</span>
                  </div>
                  {renderChanges(log.changes)}
                </div>

                <div className="flex items-start gap-2">
                  <div className="text-right text-xs text-slate-500">
                    <div>{new Date(log.timestamp).toLocaleDateString('en-PH')}</div>
                    <div>{new Date(log.timestamp).toLocaleTimeString('en-PH')}</div>
                  </div>
                  {isBoss && (
                    <button onClick={() => deleteLog(log.id)} className="btn-danger">
                      Delete
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

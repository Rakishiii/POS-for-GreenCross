'use client'

import { useCallback, useEffect, useState } from 'react'
import { getStoredUser, type SessionUser } from '@/lib/session'
import ConfirmModal from '@/app/components/ConfirmModal'
import Pagination from '@/app/components/Pagination'
import PrintReportLink from '@/app/components/PrintReportLink'

const PAGE_SIZE = 30
type AuditFilter = 'ALL' | 'EDIT' | 'DELETE' | 'VOID' | 'STOCK_ADJUSTMENT' | 'EXPORT'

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
  const [filter, setFilter] = useState<AuditFilter>('ALL')
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null)
  const [pendingDeleteLog, setPendingDeleteLog] = useState<AuditLog | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [messageTone, setMessageTone] = useState<'success' | 'error'>('success')
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  })
  const [counts, setCounts] = useState<Record<string, number>>({ ALL: 0 })

  useEffect(() => {
    setCurrentUser(getStoredUser())
  }, [])

  const fetchLogs = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
        action: filter,
      })
      const response = await fetch(`/api/audit-logs?${params.toString()}`, { cache: 'no-store' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to fetch logs')
      setLogs(Array.isArray(data.items) ? data.items : [])
      setCounts(data.counts || { ALL: 0 })
      if (data.pagination) {
        setPagination(data.pagination)
        if (data.pagination.page !== page) setPage(data.pagination.page)
      }
    } catch (error) {
      console.error('Error fetching logs:', error)
      setMessageTone('error')
      setMessage('Failed to refresh audit logs.')
    } finally {
      setLoading(false)
    }
  }, [filter, page])

  useEffect(() => {
    void fetchLogs()
  }, [fetchLogs])

  const canManage = ['Manager', 'Admin'].includes(currentUser?.role || '')

  async function deleteLog(id: number) {
    if (!canManage) {
      setMessageTone('error')
      setMessage('Manager or Admin access required.')
      return
    }

    const log = logs.find((entry) => entry.id === id)
    if (!log) {
      setLogs((current) => current.filter((entry) => entry.id !== id))
      setMessageTone('error')
      setMessage('That audit log is no longer available. The list was refreshed.')
      await fetchLogs()
      return
    }

    setMessage('')
    setPendingDeleteLog(log)
  }

  async function confirmDeleteLog() {
    if (!pendingDeleteLog) return

    const logId = pendingDeleteLog.id
    setDeleteLoading(true)

    try {
      const response = await fetch(`/api/audit-logs/${logId}`, {
        method: 'DELETE',
      })
      if (response.ok) {
        setLogs((current) => current.filter((entry) => entry.id !== logId))
        setMessageTone('success')
        setMessage('Audit log deleted and rollback applied when applicable.')
        await fetchLogs()
      } else {
        const data = await response.json().catch(() => ({}))
        if (response.status === 404) {
          setLogs((current) => current.filter((entry) => entry.id !== logId))
          setMessageTone('success')
          setMessage('That audit log was already deleted. The list has been refreshed.')
          await fetchLogs()
        } else {
          setMessageTone('error')
          setMessage(data.error || 'Failed to delete log')
        }
      }
    } catch (error) {
      console.error('Error deleting log:', error)
      setMessageTone('error')
      setMessage('Failed to delete log.')
    } finally {
      setDeleteLoading(false)
      setPendingDeleteLog(null)
    }
  }

  function selectFilter(nextFilter: AuditFilter) {
    setFilter(nextFilter)
    setPage(1)
  }

  function formatChangeLabel(key: string) {
    return key
      .replace(/_/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  }

  function formatActorLabel(value: string) {
    if (!value) return 'Unknown'
    if (value.includes('(')) return value

    const normalized = value.toLowerCase()
    if (normalized === 'pharmacist') return 'Pharmacist'
    if (normalized === 'boss') return 'Admin'
    if (normalized === 'admin') return 'Admin'
    if (normalized === 'manager') return 'Manager'
    return value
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
          {Object.entries(changes)
            .filter(([key]) => key !== 'batch_id')
            .map(([key, value]: [string, any]) => (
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

  function getDeleteMessage(log: AuditLog | null) {
    if (!log) return ''

    if (log.action === 'SHIFT_CLOSE') {
      return `Delete shift close audit log for ${log.medicine_name}? This removes the audit entry only. The saved shift close record stays in Shift Close history.`
    }

    if (log.action === 'STOCK_ADJUSTMENT') {
      return `Stock adjustment logs are kept for inventory traceability.`
    }

    return `Delete ${log.action.toLowerCase()} log for ${log.medicine_name}? This will restore the previous values before removing the log.`
  }

  if (loading) return <div className="py-8 text-center text-sm text-slate-500">Loading logs...</div>

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Audit Log</h1>
          <p className="mt-1 text-sm text-slate-600">Track medicine and sales changes over time</p>
        </div>
        <PrintReportLink href={`/print/audit?action=${filter}`} label="Print audit log" />
      </div>

      {!canManage ? (
        <div className="card mb-4 border-emerald-200/80 bg-gradient-to-r from-white to-emerald-50/80 p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-700">
            Read Only
          </p>
          <p className="mt-1 text-sm font-medium text-slate-700">
            Sign in as Manager or Admin to delete audit logs.
          </p>
        </div>
      ) : (
        <div className="card mb-4 border-emerald-200 bg-emerald-50/60 p-3">
          <p className="text-sm font-semibold text-emerald-900">Manager/Admin mode enabled</p>
        </div>
      )}

      {message && (
        <div
          className={`mb-4 rounded-lg border px-4 py-3 text-sm font-medium ${
            messageTone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {message}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        <button
          onClick={() => selectFilter('ALL')}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${
            filter === 'ALL' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          All ({counts.ALL || 0})
        </button>
        <button
          onClick={() => selectFilter('EDIT')}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${
            filter === 'EDIT' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          Edits ({counts.EDIT || 0})
        </button>
        <button
          onClick={() => selectFilter('DELETE')}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${
            filter === 'DELETE' ? 'bg-red-600 text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          Deletions ({counts.DELETE || 0})
        </button>
        <button
          onClick={() => selectFilter('VOID')}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${
            filter === 'VOID' ? 'bg-red-700 text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          Voids ({counts.VOID || 0})
        </button>
        <button
          onClick={() => selectFilter('STOCK_ADJUSTMENT')}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${
            filter === 'STOCK_ADJUSTMENT' ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          Stock ({counts.STOCK_ADJUSTMENT || 0})
        </button>
        <button
          onClick={() => selectFilter('EXPORT')}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${
            filter === 'EXPORT' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'
          }`}
        >
          Exports ({counts.EXPORT || 0})
        </button>
      </div>

      {logs.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500">No audit logs yet.</div>
      ) : (
        <div className="space-y-2">
          {logs.map((log) => (
            <div key={log.id} className="card p-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                        log.action === 'DELETE' || log.action === 'VOID'
                          ? 'bg-red-100 text-red-700'
                          : log.action === 'STOCK_ADJUSTMENT'
                            ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-blue-100 text-blue-700'
                      }`}
                    >
                      {log.action}
                    </span>
                    <span className="text-sm font-semibold text-slate-900">{log.medicine_name}</span>
                    <span className="text-xs text-slate-500">by {formatActorLabel(log.user_type)}</span>
                  </div>
                  {renderChanges(log.changes)}
                </div>

                <div className="flex items-start gap-2">
                  <div className="text-right text-xs text-slate-500">
                    <div>{new Date(log.timestamp).toLocaleDateString('en-PH')}</div>
                    <div>{new Date(log.timestamp).toLocaleTimeString('en-PH')}</div>
                  </div>
                  {canManage &&
                    log.action !== 'VOID' &&
                    log.action !== 'STOCK_ADJUSTMENT' &&
                    log.action !== 'EXPORT' && (
                    <button onClick={() => deleteLog(log.id)} className="btn-danger">
                      Delete
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            pageSize={pagination.limit}
            itemLabel="audit logs"
            disabled={deleteLoading}
            onPageChange={setPage}
          />
        </div>
      )}

      <ConfirmModal
        open={!!pendingDeleteLog}
        title="Delete Audit Log"
        message={getDeleteMessage(pendingDeleteLog)}
        confirmLabel="Delete log"
        cancelLabel="Keep log"
        tone="danger"
        loading={deleteLoading}
        onConfirm={confirmDeleteLog}
        onClose={() => {
          if (!deleteLoading) {
            setPendingDeleteLog(null)
          }
        }}
      />
    </div>
  )
}

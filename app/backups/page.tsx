'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import PrintButton from '@/app/components/PrintButton'
import { getStoredUser, type SessionUser } from '@/lib/session'

type BackupFile = {
  name: string
  size: number
  modifiedAt: string
}

type BackupStatus = {
  backupDir: string
  files: BackupFile[]
  latestFile: BackupFile | null
  latestRun: {
    status: string
    started_at: string
    finished_at: string | null
    message: string | null
  } | null
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function BackupsPage() {
  const router = useRouter()
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null)
  const [status, setStatus] = useState<BackupStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    const user = getStoredUser()
    setCurrentUser(user)
    if (!user || user.role !== 'Admin') {
      router.replace('/dashboard')
      return
    }
    void loadStatus()
  }, [router])

  async function loadStatus() {
    setLoading(true)
    setMessage('')
    try {
      const response = await fetch('/api/backups', {
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to load backups')
      setStatus(data)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Failed to load backups')
    } finally {
      setLoading(false)
    }
  }

  async function runBackup() {
    setRunning(true)
    setMessage('')
    try {
      const response = await fetch('/api/backups', {
        method: 'POST',
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Backup failed')
      setMessage('Backup completed.')
      await loadStatus()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Backup failed')
      await loadStatus()
    } finally {
      setRunning(false)
    }
  }

  if (!currentUser || currentUser.role !== 'Admin') return null

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Backup Status</h1>
          <p className="mt-1 text-sm text-slate-600">Check recent backups and run a manual backup</p>
        </div>
        <div className="flex gap-2">
        <PrintButton label="Print" />
        <button onClick={runBackup} disabled={running || loading} className="btn-primary">
          {running ? 'Running backup...' : 'Run backup now'}
        </button>
        </div>
      </div>

      {message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          {message}
        </div>
      )}

      {loading ? (
        <div className="card p-8 text-center text-sm text-slate-500">Loading backup status...</div>
      ) : status ? (
        <>
          <div className="grid gap-3 lg:grid-cols-3">
            <div className="card p-4 lg:col-span-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Backup Folder</p>
              <p className="mt-2 break-all text-sm font-medium text-slate-900">{status.backupDir}</p>
            </div>
            <div className="card p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Latest Backup File</p>
              {status.latestFile ? (
                <>
                  <p className="mt-2 text-sm font-semibold text-slate-900">{status.latestFile.name}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {new Date(status.latestFile.modifiedAt).toLocaleString('en-PH')} | {formatBytes(status.latestFile.size)}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-red-700">No backup files found.</p>
              )}
            </div>
          </div>

          <div className="card p-4">
            <h2 className="text-base font-semibold text-slate-900">Latest Backup Run</h2>
            {status.latestRun ? (
              <div className="mt-3 text-sm text-slate-700">
                <p>Status: <span className="font-semibold text-slate-900">{status.latestRun.status}</span></p>
                <p>Started: {new Date(status.latestRun.started_at).toLocaleString('en-PH')}</p>
                {status.latestRun.finished_at && <p>Finished: {new Date(status.latestRun.finished_at).toLocaleString('en-PH')}</p>}
                {status.latestRun.message && (
                  <pre className="mt-3 max-h-48 overflow-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-100">
                    {status.latestRun.message}
                  </pre>
                )}
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-500">No backup run has been recorded yet.</p>
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="border-b border-slate-200 px-4 py-3">
              <h2 className="text-base font-semibold text-slate-900">Backup Files</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">File</th>
                    <th className="px-4 py-3">Modified</th>
                    <th className="px-4 py-3">Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {status.files.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-6 text-center text-slate-500">No backup files found.</td>
                    </tr>
                  ) : (
                    status.files.map((file) => (
                      <tr key={file.name}>
                        <td className="px-4 py-3 font-medium text-slate-900">{file.name}</td>
                        <td className="px-4 py-3 text-slate-600">{new Date(file.modifiedAt).toLocaleString('en-PH')}</td>
                        <td className="px-4 py-3 text-slate-600">{formatBytes(file.size)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  )
}

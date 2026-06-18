'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

const DASHBOARD_AUTO_REFRESH_MS = 15000

function formatRefreshTime(value: Date | null) {
  return value
    ? value.toLocaleTimeString('en-PH', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'Waiting...'
}

export default function DashboardAutoRefresh() {
  const router = useRouter()
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null)

  useEffect(() => {
    setLastRefresh(new Date())

    const refreshDashboard = () => {
      if (document.visibilityState !== 'visible') return
      setLastRefresh(new Date())
      router.refresh()
    }

    const intervalId = window.setInterval(refreshDashboard, DASHBOARD_AUTO_REFRESH_MS)
    document.addEventListener('visibilitychange', refreshDashboard)

    return () => {
      window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', refreshDashboard)
    }
  }, [router])

  return (
    <p className="text-xs font-medium text-emerald-700">
      Auto-refreshes every {DASHBOARD_AUTO_REFRESH_MS / 1000}s · Last updated {formatRefreshTime(lastRefresh)}
    </p>
  )
}

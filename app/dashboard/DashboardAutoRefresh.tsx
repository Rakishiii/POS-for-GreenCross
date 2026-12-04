'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { formatTime } from '@/lib/format'

const DASHBOARD_AUTO_REFRESH_MS = 15000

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
    <p className="no-print text-sm text-slate-500">
      Updates every {DASHBOARD_AUTO_REFRESH_MS / 1000} seconds{lastRefresh ? `, last at ${formatTime(lastRefresh)}` : ''}
    </p>
  )
}

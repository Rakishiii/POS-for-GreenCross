'use client'

import { plural } from '@/lib/format'

import { useEffect, useState } from 'react'
import {
  OFFLINE_QUEUE_EVENT,
  getQueuedSalesCount,
  syncQueuedSales,
} from '@/lib/offline-pos'

export default function OfflineStatusBanner() {
  const [isOffline, setIsOffline] = useState(false)
  const [queuedCount, setQueuedCount] = useState(0)
  const [isSyncing, setIsSyncing] = useState(false)

  useEffect(() => {
    let mounted = true
    let syncing = false

    const refreshQueueCount = async () => {
      const count = await getQueuedSalesCount()
      if (mounted) {
        setQueuedCount(count)
      }
    }

    const syncQueue = async () => {
      if (syncing || !window.navigator.onLine) return

      syncing = true
      if (mounted) setIsSyncing(true)

      try {
        const result = await syncQueuedSales()
        if (mounted) {
          setQueuedCount(result.remaining)
        }
      } finally {
        syncing = false
        if (mounted) setIsSyncing(false)
      }
    }

    const handleOnline = async () => {
      if (!mounted) return
      setIsOffline(false)
      await syncQueue()
      await refreshQueueCount()
    }

    const handleOffline = () => {
      if (!mounted) return
      setIsOffline(true)
    }

    const handleQueueUpdate = (event: Event) => {
      const customEvent = event as CustomEvent<{ count?: number }>
      if (typeof customEvent.detail?.count === 'number') {
        setQueuedCount(customEvent.detail.count)
      } else {
        void refreshQueueCount()
      }
    }

    setIsOffline(!window.navigator.onLine)
    void refreshQueueCount()
    if (window.navigator.onLine) {
      void syncQueue()
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    window.addEventListener(OFFLINE_QUEUE_EVENT, handleQueueUpdate as EventListener)

    return () => {
      mounted = false
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener(OFFLINE_QUEUE_EVENT, handleQueueUpdate as EventListener)
    }
  }, [])

  // Online with nothing queued: no banner, even while a (no-op) sync runs on page load.
  if (!isOffline && queuedCount === 0) {
    return null
  }

  let message = ''
  if (isOffline) {
    message =
      queuedCount > 0
        ? `No connection. ${plural(queuedCount, 'saved sale')} waiting to send.`
        : 'Offline mode. New sales will be queued locally.'
  } else if (isSyncing) {
    message = `Back online. Sending ${plural(queuedCount, 'saved sale')}...`
  } else {
    message = `${plural(queuedCount, 'saved sale')} waiting to send.`
  }

  return (
    <div role="status" className="pointer-events-none fixed left-1/2 top-2 z-[70] w-max max-w-[90vw] -translate-x-1/2 rounded-lg border border-emerald-300 bg-emerald-950/90 px-3 py-2 text-xs font-medium text-emerald-50 no-print">
      {message}
    </div>
  )
}

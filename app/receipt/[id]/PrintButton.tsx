'use client'

import { useEffect } from 'react'

export default function PrintButton({
  autoPrint = false,
  label = 'Print Receipt',
}: {
  autoPrint?: boolean
  label?: string
}) {
  useEffect(() => {
    if (!autoPrint) return

    const timeoutId = window.setTimeout(() => {
      window.print()
    }, 300)

    return () => window.clearTimeout(timeoutId)
  }, [autoPrint])

  return (
    <button
      onClick={() => window.print()}
      className="btn-primary"
    >
      {label}
    </button>
  )
}

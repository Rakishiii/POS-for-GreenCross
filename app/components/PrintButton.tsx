'use client'

import { useEffect } from 'react'

/** Prints the current page. Everything marked .no-print (navigation, buttons) is hidden on paper. */
export default function PrintButton({
  label = 'Print',
  autoPrint = false,
  className = 'btn-secondary',
}: {
  label?: string
  autoPrint?: boolean
  className?: string
}) {
  useEffect(() => {
    if (!autoPrint) return
    const timeoutId = window.setTimeout(() => window.print(), 300)
    return () => window.clearTimeout(timeoutId)
  }, [autoPrint])

  return (
    <button type="button" onClick={() => window.print()} className={`no-print ${className}`}>
      {label}
    </button>
  )
}

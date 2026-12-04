'use client'

import { useEffect } from 'react'

export const RECEIPT_SIZE_COOKIE = 'receipt_size'

/** Remembers the receipt size chosen on this device so the next receipt opens the same way. */
export default function ReceiptSizeMemory({ size }: { size: string }) {
  useEffect(() => {
    document.cookie = `${RECEIPT_SIZE_COOKIE}=${size}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`
  }, [size])
  return null
}

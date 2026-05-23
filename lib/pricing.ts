export type PriceMode = 'srp' | 'reseller' | 'wholesaler'

export function getPriceByMode(medicine: any, mode?: PriceMode) {
  if (!mode && typeof window !== 'undefined') {
    // read fallback from localStorage
    mode = (localStorage.getItem('priceMode') as PriceMode) || 'srp'
  }

  if (!medicine) return 0

  switch (mode) {
    case 'reseller':
      return medicine.reseller_price ?? medicine.selling_price ?? 0
    case 'wholesaler':
      return medicine.wholesaler_price ?? medicine.selling_price ?? 0
    default:
      return medicine.selling_price ?? 0
  }
}

import { useEffect, useState } from 'react'

export function usePriceMode(): [PriceMode, (m: PriceMode) => void] {
  const [mode, setMode] = useState<PriceMode>(() => {
    if (typeof window === 'undefined') return 'srp'
    return (localStorage.getItem('priceMode') as PriceMode) || 'srp'
  })

  useEffect(() => {
    const onStorage = () => setMode((localStorage.getItem('priceMode') as PriceMode) || 'srp')
    const onCustom = () => setMode((localStorage.getItem('priceMode') as PriceMode) || 'srp')
    window.addEventListener('storage', onStorage)
    window.addEventListener('priceModeChanged', onCustom)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('priceModeChanged', onCustom)
    }
  }, [])

  const setAndPersist = (m: PriceMode) => {
    if (typeof window === 'undefined') return
    localStorage.setItem('priceMode', m)
    setMode(m)
    window.dispatchEvent(new Event('priceModeChanged'))
  }

  return [mode, setAndPersist]
}

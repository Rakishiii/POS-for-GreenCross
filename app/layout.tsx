import './globals.css'
import type { Metadata, Viewport } from 'next'
import AppShell from './AppShell'
import OfflineStatusBanner from './OfflineStatusBanner'

export const metadata: Metadata = {
  title: 'Pharmacy POS System',
  description: 'Complete pharmacy point of sale system',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/icons/greencross_logo-removebg-preview.png',
    apple: '/icons/greencross_logo-removebg-preview.png',
    shortcut: '/icons/greencross_logo-removebg-preview.png',
  },
}

export const viewport: Viewport = {
  themeColor: '#047857',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>
        <AppShell>{children}</AppShell>
        <OfflineStatusBanner />
      </body>
    </html>
  )
}

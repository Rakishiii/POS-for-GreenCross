import './globals.css'
import type { Metadata, Viewport } from 'next'
import Link from 'next/link'
import { Plus_Jakarta_Sans, Space_Grotesk } from 'next/font/google'
import { DesktopSidebarLinks, MobileTopLinks } from './SidebarLinks'
import OfflineStatusBanner from './OfflineStatusBanner'

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-jakarta',
})

const space = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-space',
})

export const metadata: Metadata = {
  title: 'Pharmacy POS System',
  description: 'Complete pharmacy point of sale system',
  manifest: '/manifest.webmanifest',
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
      <body className={`${jakarta.variable} ${space.variable}`}>
        <div className="min-h-screen md:flex">
          <aside className="hidden w-64 border-r border-emerald-700/60 bg-gradient-to-b from-emerald-800 via-emerald-700 to-green-700 p-4 text-white md:flex md:flex-col md:sticky md:top-0 md:h-screen">
            <Link
              href="/dashboard"
              className="rounded-xl border border-emerald-400/40 bg-emerald-900/30 px-3 py-3"
            >
              <p className="text-[11px] uppercase tracking-[0.18em] text-emerald-100/80">Green Cross</p>
              <p className="mt-1 text-lg font-semibold leading-tight">Pharmacy POS</p>
            </Link>

            <div className="mt-5">
              <DesktopSidebarLinks />
            </div>

            <div className="mt-auto rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3">
              <p className="text-xs text-emerald-100/80">Tip</p>
              <p className="mt-1 text-xs leading-relaxed text-emerald-50/90">
                Use POS for checkout and Medicines for stock updates.
              </p>
            </div>
          </aside>

          <div className="min-w-0 flex-1">
            <header className="border-b border-emerald-100 bg-white/90 px-4 py-3 backdrop-blur md:hidden">
              <Link href="/dashboard" className="text-sm font-semibold tracking-tight text-emerald-900">
                GreenCross Pharmacy
              </Link>
              <MobileTopLinks />
            </header>

            <main className="mx-auto w-full max-w-7xl px-3 py-4 sm:px-4 sm:py-5 md:px-5">
              {children}
            </main>
          </div>
        </div>
        <OfflineStatusBanner />
      </body>
    </html>
  )
}

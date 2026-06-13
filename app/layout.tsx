import './globals.css'
import type { Metadata, Viewport } from 'next'
import Script from 'next/script'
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
      <head>
        <Script id="clear-stale-localhost-cache" strategy="beforeInteractive">{`
          (function () {
            try {
              var host = window.location.hostname;
              if (host !== 'localhost' && host !== '127.0.0.1') return;

              var flag = 'pharmacy-pos-bootstrap-cleaned';
              if (sessionStorage.getItem(flag)) return;
              sessionStorage.setItem(flag, 'true');

              if ('serviceWorker' in navigator) {
                navigator.serviceWorker.getRegistrations().then(function (registrations) {
                  registrations.forEach(function (registration) {
                    registration.unregister();
                  });
                });
              }

              if ('caches' in window) {
                caches.keys().then(function (cacheNames) {
                  cacheNames.forEach(function (cacheName) {
                    caches.delete(cacheName);
                  });
                });
              }

              window.location.reload();
            } catch (error) {
              console.error('Failed to clear stale localhost caches:', error);
            }
          })();
        `}</Script>
      </head>
      <body>
        <AppShell>{children}</AppShell>
        <OfflineStatusBanner />
      </body>
    </html>
  )
}

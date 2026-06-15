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

              var flag = 'pharmacy-pos-bootstrap-cleaned-v2';
              if (sessionStorage.getItem(flag)) return;

              var cleanupTasks = [];

              if ('serviceWorker' in navigator) {
                cleanupTasks.push(
                  navigator.serviceWorker.getRegistrations().then(function (registrations) {
                    return Promise.all(registrations.map(function (registration) {
                      return registration.unregister();
                    }));
                  })
                );
              }

              if ('caches' in window) {
                cleanupTasks.push(
                  caches.keys().then(function (cacheNames) {
                    return Promise.all(cacheNames.map(function (cacheName) {
                      return caches.delete(cacheName);
                    }));
                  })
                );
              }

              Promise.all(cleanupTasks)
                .then(function () {
                  sessionStorage.setItem(flag, 'true');
                  window.location.reload();
                })
                .catch(function (error) {
                  sessionStorage.setItem(flag, 'true');
                  console.error('Failed to clear stale localhost caches:', error);
                });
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

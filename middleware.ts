import { NextRequest, NextResponse } from 'next/server'
import { SESSION_COOKIE, verifySessionToken } from '@/lib/session-token'

// Pages and APIs that work without a login. They still receive the actor
// headers when a valid session exists (e.g. an Admin creating an account).
const PUBLIC_PAGES = new Set(['/login', '/signup', '/offline'])
const PUBLIC_APIS = new Set([
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/register',
  '/api/auth/session',
  '/api/auth/unlock',
])

const ACTOR_HEADERS = ['x-actor-id', 'x-actor-name', 'x-actor-role']

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const isApi = pathname.startsWith('/api/')
  const isPublic = isApi ? PUBLIC_APIS.has(pathname) : PUBLIC_PAGES.has(pathname) || pathname === '/'

  // Never trust identity headers sent by the browser; only the verified cookie sets them.
  const headers = new Headers(request.headers)
  ACTOR_HEADERS.forEach((name) => headers.delete(name))

  let session = null
  try {
    session = await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value)
  } catch (error) {
    console.error(error)
    return NextResponse.json({ error: 'Server login is not configured. Restart with start-pharmacy.bat.' }, { status: 500 })
  }

  if (session) {
    headers.set('x-actor-id', String(session.uid))
    headers.set('x-actor-name', encodeURIComponent(session.name))
    headers.set('x-actor-role', session.role)
  } else if (!isPublic) {
    if (isApi) {
      return NextResponse.json({ error: 'Your session has ended. Please log in again.' }, { status: 401 })
    }
    const loginUrl = new URL('/login', request.url)
    return NextResponse.redirect(loginUrl)
  }

  return NextResponse.next({ request: { headers } })
}

export const config = {
  // Skip build assets, icons and PWA files.
  matcher: ['/((?!_next/static|_next/image|icons/|favicon.ico|manifest.webmanifest|sw.js|workbox-|fallback-).*)'],
}

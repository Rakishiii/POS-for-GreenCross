import { prisma } from '@/lib/prisma'
import { verifyPassword } from '@/lib/auth'
import { NextRequest, NextResponse } from 'next/server'
import { checkRateLimit } from '@/lib/rateLimiter'
import { isValidEmail, isValidPassword, sanitizeString } from '@/lib/validation'
import { attachSessionCookie } from '@/lib/session-cookie'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const email = sanitizeString(body.email).toLowerCase()
    const password = typeof body.password === 'string' ? body.password : ''

    // Rate limit per IP (best-effort). Uses X-Forwarded-For header if present.
    const ipHeader = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'local'
    const ip = String(ipHeader).split(',')[0].trim()
    const rateKey = `login:${ip}`
    const rl = checkRateLimit(rateKey, 30, 60_000) // 30 reqs per minute per IP
    if (!rl.ok) {
      return NextResponse.json({ error: `Too many requests. Try again in ${rl.retryAfter} second(s).` }, { status: 429 })
    }

    if (!isValidEmail(email) || !isValidPassword(password)) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 400 })
    }

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required' }, { status: 400 })
    }

    const MAX_FAILED = 5
    const LOCKOUT_MINUTES = 15

    const user = await prisma.user.findUnique({ where: { email } })

    // If user doesn't exist or is inactive, do not reveal existence. Return generic error.
    if (!user || !user.is_active) {
      // Small delay to make timing attacks harder
      await new Promise((r) => setTimeout(r, 200))
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
    }

    // Check if account is locked
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      const diffMs = new Date(user.locked_until).getTime() - Date.now()
      const minutesLeft = Math.ceil(diffMs / 60000)
      return NextResponse.json({ error: `Account locked due to too many failed attempts. Try again in ${minutesLeft} minute(s).` }, { status: 423 })
    }

    const passwordMatches = verifyPassword(password, user.password_hash)
    if (!passwordMatches) {
      // Increment failed attempts
      const updated = await prisma.user.update({
        where: { id: user.id },
        data: { failed_login_attempts: { increment: 1 } },
        select: { failed_login_attempts: true },
      })

      if (updated.failed_login_attempts >= MAX_FAILED) {
        const lockUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000)
        await prisma.user.update({
          where: { id: user.id },
          data: { locked_until: lockUntil, failed_login_attempts: 0 },
        })
        return NextResponse.json({ error: `Account locked due to too many failed attempts. Try again in ${LOCKOUT_MINUTES} minutes.` }, { status: 423 })
      }

      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 })
    }

    // Successful login — clear failed attempts and locked_until
    await prisma.user.update({
      where: { id: user.id },
      data: { failed_login_attempts: 0, locked_until: null },
    })

    const response = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    })
    return attachSessionCookie(response, user)
  } catch (error) {
    console.error('Login error:', error)
    return NextResponse.json({ error: 'Failed to log in' }, { status: 500 })
  }
}

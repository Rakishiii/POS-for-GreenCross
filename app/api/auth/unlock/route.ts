import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'

// Admin unlock endpoint for local admin usage.
// Requires header `x-admin-secret` to match process.env.ADMIN_UNLOCK_SECRET
export async function POST(request: NextRequest) {
  try {
    const secret = request.headers.get('x-admin-secret') || ''
    if (!process.env.ADMIN_UNLOCK_SECRET || secret !== process.env.ADMIN_UNLOCK_SECRET) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!email) return NextResponse.json({ error: 'Email is required' }, { status: 400 })

    const user = await prisma.user.findUnique({ where: { email } })
    if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 })

    await prisma.user.update({ where: { id: user.id }, data: { failed_login_attempts: 0, locked_until: null } })

    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('Unlock error:', err)
    return NextResponse.json({ error: 'Failed to unlock' }, { status: 500 })
  }
}

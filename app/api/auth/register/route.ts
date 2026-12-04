import { prisma } from '@/lib/prisma'
import { hashPassword } from '@/lib/auth'
import { NextRequest, NextResponse } from 'next/server'
import { isValidEmail, isValidPassword, sanitizeString } from '@/lib/validation'
import { requireAdmin } from '@/lib/server-auth'

const VALID_ROLES = new Set(['Cashier', 'Pharmacist', 'Manager', 'Admin'])

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const name = sanitizeString(body.name)
    const email = sanitizeString(body.email).toLowerCase()
    const password = typeof body.password === 'string' ? body.password : ''
    const requestedRole = sanitizeString(body.role) || 'Cashier'
    const role = VALID_ROLES.has(requestedRole) ? requestedRole : 'Cashier'

    if (!name || !email || !password) {
      return NextResponse.json({ error: 'Name, email, and password are required' }, { status: 400 })
    }

    if (!isValidEmail(email) || !isValidPassword(password)) {
      return NextResponse.json({ error: 'Invalid email or password format' }, { status: 400 })
    }

    const userCount = await prisma.user.count()
    if (userCount > 0) {
      const access = await requireAdmin(request)
      if (access.response) return access.response
    }

    const existingUser = await prisma.user.findUnique({ where: { email } })
    if (existingUser) {
      return NextResponse.json({ error: 'Email is already registered' }, { status: 409 })
    }

    const user = await prisma.user.create({
      data: {
        name,
        email,
        password_hash: hashPassword(password),
        role,
      },
    })

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    })
  } catch (error) {
    console.error('Register error:', error)
    return NextResponse.json({ error: 'Failed to create account' }, { status: 500 })
  }
}

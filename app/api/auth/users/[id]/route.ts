import { prisma } from '@/lib/prisma'
import { hashPassword } from '@/lib/auth'
import { requireAdmin } from '@/lib/server-auth'
import { ROLES } from '@/lib/roles'
import { isValidPassword } from '@/lib/validation'
import { NextRequest, NextResponse } from 'next/server'

const VALID_ROLES = new Set<string>(ROLES)

function parseUserId(value: string) {
  const id = Number.parseInt(value, 10)
  return Number.isInteger(id) && id > 0 ? id : null
}

/** Counts active admins other than the given user, so the store is never left without one. */
function countOtherActiveAdmins(userId: number) {
  return prisma.user.count({ where: { role: 'Admin', is_active: true, id: { not: userId } } })
}

const PUBLIC_USER = { id: true, email: true, name: true, role: true, is_active: true, locked_until: true, created_at: true } as const

// Admin account actions: { action: 'reactivate' | 'unlock' | 'role' | 'password', role?, password? }
export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const access = await requireAdmin(request)
    if (access.response) return access.response

    const userId = parseUserId(params.id)
    if (!userId) return NextResponse.json({ error: 'Invalid user ID' }, { status: 400 })

    const user = await prisma.user.findUnique({ where: { id: userId } })
    if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 })

    const body = await request.json().catch(() => ({}))
    const action = typeof body.action === 'string' ? body.action : ''

    let data: { is_active?: boolean; role?: string; password_hash?: string; failed_login_attempts?: number; locked_until?: null }

    switch (action) {
      case 'reactivate':
        data = { is_active: true, failed_login_attempts: 0, locked_until: null }
        break
      case 'unlock':
        data = { failed_login_attempts: 0, locked_until: null }
        break
      case 'role': {
        const role = typeof body.role === 'string' ? body.role : ''
        if (!VALID_ROLES.has(role)) return NextResponse.json({ error: 'Choose a valid role.' }, { status: 400 })
        if (userId === access.actor.id) {
          return NextResponse.json({ error: 'You cannot change your own role.' }, { status: 400 })
        }
        if (user.role === 'Admin' && role !== 'Admin' && user.is_active && (await countOtherActiveAdmins(userId)) === 0) {
          return NextResponse.json({ error: 'Keep at least one active Admin account.' }, { status: 400 })
        }
        data = { role }
        break
      }
      case 'password': {
        const password = typeof body.password === 'string' ? body.password : ''
        if (!isValidPassword(password)) {
          return NextResponse.json({ error: 'Password must be at least 6 characters.' }, { status: 400 })
        }
        data = { password_hash: hashPassword(password), failed_login_attempts: 0, locked_until: null }
        break
      }
      default:
        return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
    }

    const updated = await prisma.user.update({ where: { id: userId }, data, select: PUBLIC_USER })
    return NextResponse.json(updated)
  } catch (error) {
    console.error('Error updating user:', error)
    return NextResponse.json({ error: 'Failed to update account' }, { status: 500 })
  }
}

// Deactivates an account (kept for sales history; the user can no longer log in).
export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const access = await requireAdmin(request)
    if (access.response) return access.response

    const userId = parseUserId(params.id)
    if (!userId) return NextResponse.json({ error: 'Invalid user ID' }, { status: 400 })

    const user = await prisma.user.findUnique({ where: { id: userId } })
    if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 })

    if (access.actor.id === userId) {
      return NextResponse.json({ error: 'You cannot deactivate your own account while signed in.' }, { status: 400 })
    }
    if (user.role === 'Admin' && (await countOtherActiveAdmins(userId)) === 0) {
      return NextResponse.json({ error: 'Keep at least one active Admin account.' }, { status: 400 })
    }

    await prisma.user.update({ where: { id: userId }, data: { is_active: false } })
    return NextResponse.json({ message: 'User deactivated successfully' })
  } catch (error) {
    console.error('Error deactivating user:', error)
    return NextResponse.json({ error: 'Failed to deactivate user' }, { status: 500 })
  }
}

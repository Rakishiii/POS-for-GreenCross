import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/server-auth'
import { NextRequest, NextResponse } from 'next/server'

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const access = await requireAdmin(request)
    if (access.response) return access.response

    const userId = parseInt(params.id, 10)

    if (isNaN(userId)) {
      return NextResponse.json(
        { error: 'Invalid user ID' },
        { status: 400 }
      )
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
    })

    if (!user) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      )
    }

    if (access.actor.id === userId) {
      return NextResponse.json(
        { error: 'You cannot deactivate your own account while signed in.' },
        { status: 400 }
      )
    }

    await prisma.user.update({
      where: { id: userId },
      data: { is_active: false },
    })

    return NextResponse.json({ message: 'User deactivated successfully' })
  } catch (error: any) {
    console.error('Error deleting user:', error)
    return NextResponse.json(
      { error: 'Failed to delete user' },
      { status: 500 }
    )
  }
}

import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/server-auth'
import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: NextRequest) {
  try {
    const access = await requireAdmin(request)
    if (access.response) return access.response

    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        is_active: true,
        locked_until: true,
        created_at: true,
      },
      orderBy: [{ is_active: 'desc' }, { name: 'asc' }],
    })

    return NextResponse.json(users)
  } catch (error: any) {
    return NextResponse.json(
      { error: 'Failed to fetch users' },
      { status: 500 }
    )
  }
}

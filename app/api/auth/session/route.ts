import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getRequestActor } from '@/lib/server-auth'
import { clearSessionCookie } from '@/lib/session-cookie'

export const dynamic = 'force-dynamic'

/** Lets the app confirm its stored login is still valid on the server. */
export async function GET(request: NextRequest) {
  const actor = getRequestActor(request)
  const user = actor.id
    ? await prisma.user.findUnique({
        where: { id: actor.id },
        select: { id: true, email: true, name: true, role: true, is_active: true },
      })
    : null

  if (!user || !user.is_active) {
    return clearSessionCookie(NextResponse.json({ error: 'Not logged in' }, { status: 401 }))
  }

  return NextResponse.json({ user: { id: user.id, email: user.email, name: user.name, role: user.role } })
}

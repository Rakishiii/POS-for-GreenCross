import { NextRequest, NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { roleAtLeast } from '@/lib/roles'

export { ROLE_ORDER, roleAtLeast } from '@/lib/roles'

export type RequestActor = {
  id: number | null
  name: string
  role: string
}

/**
 * The middleware verifies the session cookie and sets these headers itself
 * (anything the browser sent under these names is removed first).
 */
function actorFromHeaders(source: Headers): RequestActor {
  const parsedId = Number(source.get('x-actor-id')?.trim() || '')
  let name = source.get('x-actor-name')?.trim() || ''
  try {
    name = decodeURIComponent(name)
  } catch {
    // keep raw value
  }

  return {
    id: Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null,
    name,
    role: source.get('x-actor-role')?.trim() || '',
  }
}

export function getRequestActor(request: NextRequest): RequestActor {
  return actorFromHeaders(request.headers)
}

/** Re-reads the user so deactivated accounts and role changes apply immediately. */
async function loadActiveActor(actor: RequestActor): Promise<RequestActor | null> {
  if (!actor.id) return null
  const user = await prisma.user.findUnique({
    where: { id: actor.id },
    select: { id: true, name: true, role: true, is_active: true },
  })
  if (!user || !user.is_active) return null
  return { id: user.id, name: user.name, role: user.role }
}

export async function requireMinimumRole(request: NextRequest, minimumRole: string) {
  const actor = await loadActiveActor(getRequestActor(request))

  if (!actor) {
    return {
      actor: getRequestActor(request),
      response: NextResponse.json({ error: 'Your session has ended. Please log in again.' }, { status: 401 }),
    }
  }

  if (!roleAtLeast(actor.role, minimumRole)) {
    return {
      actor,
      response: NextResponse.json({ error: `${minimumRole} access required` }, { status: 403 }),
    }
  }

  return { actor, response: null }
}

export function requireAdmin(request: NextRequest) {
  return requireMinimumRole(request, 'Admin')
}

export function requireManager(request: NextRequest) {
  return requireMinimumRole(request, 'Manager')
}

/** For server-rendered pages (print reports): returns the actor or redirects. */
export async function requirePageRole(minimumRole = 'Cashier') {
  const actor = await loadActiveActor(actorFromHeaders(headers()))
  if (!actor) redirect('/login')
  if (!roleAtLeast(actor.role, minimumRole)) redirect('/dashboard')
  return actor
}

export function getActorLabel(actor: RequestActor) {
  if (actor.name && actor.role) return `${actor.name} (${actor.role})`
  return actor.name || actor.role || 'Unknown'
}

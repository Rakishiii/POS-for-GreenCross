import { NextRequest, NextResponse } from 'next/server'

export type RequestActor = {
  id: number | null
  name: string
  role: string
}

export const ROLE_ORDER: Record<string, number> = {
  Cashier: 1,
  Pharmacist: 2,
  Manager: 3,
  Admin: 4,
}

export function getRequestActor(request: NextRequest): RequestActor {
  const rawId = request.headers.get('x-actor-id')?.trim() || ''
  const parsedId = Number(rawId)

  return {
    id: Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null,
    name: request.headers.get('x-actor-name')?.trim() || '',
    role: request.headers.get('x-actor-role')?.trim() || '',
  }
}

export function roleAtLeast(role: string | null | undefined, minimumRole: string) {
  return (ROLE_ORDER[role || ''] || 0) >= (ROLE_ORDER[minimumRole] || 0)
}

export function requireMinimumRole(request: NextRequest, minimumRole: string) {
  const actor = getRequestActor(request)

  if (!actor.role) {
    return {
      actor,
      response: NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      ),
    }
  }

  if (!roleAtLeast(actor.role, minimumRole)) {
    return {
      actor,
      response: NextResponse.json(
        { error: `${minimumRole} access required` },
        { status: 403 }
      ),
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

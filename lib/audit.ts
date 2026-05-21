import type { NextRequest } from 'next/server'

export function getAuditActorLabel(request: NextRequest) {
  const name = request.headers.get('x-actor-name')?.trim() || ''
  const role = request.headers.get('x-actor-role')?.trim() || ''

  if (name && role) return `${name} (${role})`
  if (name) return name
  if (role) return role
  return 'Unknown'
}
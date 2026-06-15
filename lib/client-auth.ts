'use client'

import { getStoredUser } from '@/lib/session'

export function buildActorHeaders(): Record<string, string> {
  const user = getStoredUser()
  if (!user) return {}

  return {
    'x-actor-id': String(user.id),
    'x-actor-name': user.name,
    'x-actor-role': user.role,
  }
}

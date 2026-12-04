import type { NextRequest } from 'next/server'
import { getActorLabel, getRequestActor } from '@/lib/server-auth'

export function getAuditActorLabel(request: NextRequest) {
  return getActorLabel(getRequestActor(request))
}

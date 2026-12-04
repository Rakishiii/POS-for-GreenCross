'use client'

export type SessionUser = {
  id: number
  email: string
  name: string
  role: string
}

export type SessionExpiryReason = 'idle' | 'daily'

type StoredSession = SessionUser & {
  session_started_at?: string
  session_date?: string
  last_activity_at?: string
}

const SESSION_KEY = 'greencross-pharmacy-user'
const LOGOUT_MESSAGE_KEY = 'greencross-pharmacy-logout-message'
const DAILY_LOGOUT_HOUR = 19
const DAILY_LOGOUT_MINUTE = 30

const idleTimeoutMinutesByRole: Record<string, number> = {
  Cashier: 30,
  Pharmacist: 30,
  Manager: 60,
  Admin: 60,
}

function getIdleTimeoutMs(role: string) {
  const minutes = idleTimeoutMinutesByRole[role] ?? 30
  return minutes * 60 * 1000
}

function getLocalDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function getDailyCutoff(date: Date) {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    DAILY_LOGOUT_HOUR,
    DAILY_LOGOUT_MINUTE,
    0,
    0
  )
}

function getLogoutMessage(reason: SessionExpiryReason) {
  if (reason === 'idle') {
    return 'You were logged out because the system was idle.'
  }

  return 'You were logged out because the daily session ended at 7:30 PM.'
}

function readStoredSession(): StoredSession | null {
  if (typeof window === 'undefined') return null

  const raw = window.localStorage.getItem(SESSION_KEY)
  if (!raw) return null

  try {
    const parsed = JSON.parse(raw) as Partial<StoredSession> | null
    if (
      !parsed ||
      typeof parsed.id !== 'number' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.name !== 'string' ||
      typeof parsed.role !== 'string'
    ) {
      return null
    }

    return parsed as StoredSession
  } catch {
    return null
  }
}

function writeStoredSession(session: StoredSession) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(SESSION_KEY, JSON.stringify(session))
}

function publicUser(session: StoredSession): SessionUser {
  return {
    id: session.id,
    email: session.email,
    name: session.name,
    role: session.role,
  }
}

function withSessionDefaults(session: StoredSession, now = new Date()) {
  const startedAt = session.session_started_at || now.toISOString()
  const startedDate = new Date(startedAt)
  const safeStartedDate = Number.isNaN(startedDate.getTime()) ? now : startedDate

  return {
    ...session,
    session_started_at: safeStartedDate.toISOString(),
    session_date: session.session_date || getLocalDateKey(safeStartedDate),
    last_activity_at: session.last_activity_at || now.toISOString(),
  }
}

function getExpiryReason(session: StoredSession, now = new Date()): SessionExpiryReason | null {
  const normalized = withSessionDefaults(session, now)
  const startedAt = new Date(normalized.session_started_at || '')
  const lastActivityAt = new Date(normalized.last_activity_at || '')

  if (Number.isNaN(startedAt.getTime()) || Number.isNaN(lastActivityAt.getTime())) {
    return 'daily'
  }

  if (now.getTime() - lastActivityAt.getTime() > getIdleTimeoutMs(normalized.role)) {
    return 'idle'
  }

  if (normalized.session_date !== getLocalDateKey(now)) {
    return 'daily'
  }

  const cutoff = getDailyCutoff(now)
  if (now >= cutoff && startedAt < cutoff) {
    return 'daily'
  }

  return null
}

export function getStoredSessionStatus(now = new Date()): {
  user: SessionUser | null
  expired: boolean
  reason?: SessionExpiryReason
} {
  const stored = readStoredSession()
  if (!stored) {
    return { user: null, expired: false }
  }

  const normalized = withSessionDefaults(stored, now)
  const reason = getExpiryReason(normalized, now)

  if (reason) {
    expireStoredSession(reason)
    return { user: null, expired: true, reason }
  }

  if (
    stored.session_started_at !== normalized.session_started_at ||
    stored.session_date !== normalized.session_date ||
    stored.last_activity_at !== normalized.last_activity_at
  ) {
    writeStoredSession(normalized)
  }

  return { user: publicUser(normalized), expired: false }
}

export function getStoredUser(): SessionUser | null {
  return getStoredSessionStatus().user
}

export function setStoredUser(user: SessionUser) {
  if (typeof window === 'undefined') return

  const now = new Date()
  window.localStorage.removeItem(LOGOUT_MESSAGE_KEY)
  writeStoredSession({
    ...user,
    session_started_at: now.toISOString(),
    session_date: getLocalDateKey(now),
    last_activity_at: now.toISOString(),
  })
}

export function touchStoredSessionActivity(now = new Date()): SessionUser | null {
  const stored = readStoredSession()
  if (!stored) return null

  const normalized = withSessionDefaults(stored, now)
  const reason = getExpiryReason(normalized, now)
  if (reason) {
    expireStoredSession(reason)
    return null
  }

  normalized.last_activity_at = now.toISOString()
  writeStoredSession(normalized)
  return publicUser(normalized)
}

/** Tells the server to drop the login cookie. Fire-and-forget. */
function endServerSession() {
  try {
    void fetch('/api/auth/logout', { method: 'POST', keepalive: true }).catch(() => {})
  } catch {
    // offline: the cookie expires on its own
  }
}

export function expireStoredSession(reason: SessionExpiryReason) {
  if (typeof window === 'undefined') return

  window.localStorage.removeItem(SESSION_KEY)
  endServerSession()
  window.localStorage.setItem(LOGOUT_MESSAGE_KEY, getLogoutMessage(reason))
  window.dispatchEvent(new Event('storage'))
}

/** Logs out on this device and on the server. */
export function clearStoredUser() {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(SESSION_KEY)
  endServerSession()
}

/** Forgets the local login only (used when the server already says the session is gone). */
export function forgetStoredUser() {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(SESSION_KEY)
}

export function consumeLogoutMessage() {
  if (typeof window === 'undefined') return null

  const message = window.localStorage.getItem(LOGOUT_MESSAGE_KEY)
  if (message) {
    window.localStorage.removeItem(LOGOUT_MESSAGE_KEY)
  }
  return message
}

/** Refreshes name/role from the server without restarting the session timers. */
export function updateStoredUser(user: SessionUser) {
  const stored = readStoredSession()
  if (!stored) return
  if (stored.id === user.id && stored.email === user.email && stored.name === user.name && stored.role === user.role) {
    return
  }
  writeStoredSession({ ...stored, ...user })
}

'use client'

export type SessionUser = {
  id: number
  email: string
  name: string
  role: string
}

const SESSION_KEY = 'greencross-pharmacy-user'

export function getStoredUser(): SessionUser | null {
  if (typeof window === 'undefined') return null

  const raw = window.localStorage.getItem(SESSION_KEY)
  if (!raw) return null

  try {
    return JSON.parse(raw) as SessionUser
  } catch {
    return null
  }
}

export function setStoredUser(user: SessionUser) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(SESSION_KEY, JSON.stringify(user))
}

export function clearStoredUser() {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(SESSION_KEY)
}

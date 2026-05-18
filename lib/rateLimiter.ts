type Entry = { count: number; firstSeen: number }

const store = new Map<string, Entry>()

/**
 * Simple in-memory fixed-window rate limiter.
 * key: unique key per client (IP or email)
 * max: max requests per window
 * windowMs: window size in ms
 */
export function checkRateLimit(key: string, max = 60, windowMs = 60_000) {
  const now = Date.now()
  const existing = store.get(key)

  if (!existing) {
    store.set(key, { count: 1, firstSeen: now })
    return { ok: true, remaining: max - 1, retryAfter: 0 }
  }

  if (now - existing.firstSeen > windowMs) {
    // reset window
    store.set(key, { count: 1, firstSeen: now })
    return { ok: true, remaining: max - 1, retryAfter: 0 }
  }

  if (existing.count >= max) {
    const retryAfter = Math.ceil((existing.firstSeen + windowMs - now) / 1000)
    return { ok: false, remaining: 0, retryAfter }
  }

  existing.count += 1
  store.set(key, existing)
  return { ok: true, remaining: max - existing.count, retryAfter: 0 }
}

// For dev: allow clearing a key (useful in tests)
export function clearRateLimit(key: string) {
  store.delete(key)
}

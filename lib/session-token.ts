// Signed session cookie used to identify the logged-in user on every request.
// Uses Web Crypto so the same code runs in middleware (edge) and API routes (node).

export const SESSION_COOKIE = 'pos_session'
// Upper bound only. The app still logs people out when idle and at the daily cutoff.
export const SESSION_MAX_AGE_SECONDS = 16 * 60 * 60

export type SessionTokenPayload = {
  uid: number
  name: string
  role: string
  exp: number // unix seconds
}

const encoder = new TextEncoder()
let cachedKey: { secret: string; key: Promise<CryptoKey> } | null = null

function getSecret() {
  const secret = process.env.SESSION_SECRET
  if (!secret || secret.length < 32) {
    throw new Error('SESSION_SECRET is missing or too short. Run "npm run setup:secret" (start-pharmacy.bat does this automatically).')
  }
  return secret
}

function getKey() {
  const secret = getSecret()
  if (!cachedKey || cachedKey.secret !== secret) {
    cachedKey = {
      secret,
      key: crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
        'sign',
        'verify',
      ]),
    }
  }
  return cachedKey.key
}

function toBase64Url(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(value: string) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export async function createSessionToken(user: { id: number; name: string; role: string }) {
  const payload: SessionTokenPayload = {
    uid: user.id,
    name: user.name,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
  }
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)))
  const signature = await crypto.subtle.sign('HMAC', await getKey(), encoder.encode(body))
  return `${body}.${toBase64Url(new Uint8Array(signature))}`
}

export async function verifySessionToken(token: string | undefined | null): Promise<SessionTokenPayload | null> {
  if (!token) return null

  const [body, signature] = token.split('.')
  if (!body || !signature) return null

  try {
    const valid = await crypto.subtle.verify('HMAC', await getKey(), fromBase64Url(signature), encoder.encode(body))
    if (!valid) return null

    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as Partial<SessionTokenPayload>
    if (
      typeof payload.uid !== 'number' ||
      typeof payload.name !== 'string' ||
      typeof payload.role !== 'string' ||
      typeof payload.exp !== 'number' ||
      payload.exp < Date.now() / 1000
    ) {
      return null
    }

    return payload as SessionTokenPayload
  } catch {
    return null
  }
}

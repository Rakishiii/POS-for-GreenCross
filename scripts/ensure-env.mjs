// Makes sure .env has the settings the POS needs. Safe to run many times.
// - DATABASE_URL: where the SQLite database lives (older installs may not have it).
// - SESSION_SECRET: random key that signs login cookies.
// Runs automatically before dev, build and start.
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'

const envPath = path.join(process.cwd(), '.env')
let content = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : ''
const added = []

function setLine(key, value, pattern) {
  const line = `${key}="${value}"`
  if (pattern.test(content)) {
    content = content.replace(pattern, line)
  } else {
    content = `${content}${content && !content.endsWith('\n') ? '\n' : ''}${line}\n`
  }
}

// Only SQLite is supported; replace a missing or non-SQLite value with the standard location.
const databaseUrl = /^DATABASE_URL\s*=\s*"?([^"\r\n]*)"?/m.exec(content)
if (!databaseUrl || !databaseUrl[1].startsWith('file:')) {
  setLine('DATABASE_URL', 'file:./dev.db', /^DATABASE_URL\s*=.*$/m)
  added.push(databaseUrl ? 'DATABASE_URL (changed to the local SQLite file)' : 'DATABASE_URL')
}

const secret = /^SESSION_SECRET\s*=\s*"?([^"\r\n]*)"?/m.exec(content)
if (!secret || secret[1].length < 32) {
  setLine('SESSION_SECRET', crypto.randomBytes(48).toString('hex'), /^SESSION_SECRET\s*=.*$/m)
  added.push('SESSION_SECRET')
}

if (added.length > 0) {
  fs.writeFileSync(envPath, content)
  console.log(`Updated .env: ${added.join(', ')}`)
}

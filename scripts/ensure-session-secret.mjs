// Makes sure .env has a SESSION_SECRET used to sign login cookies.
// Runs automatically before dev, build and start. Safe to run many times.
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'

const envPath = path.join(process.cwd(), '.env')
const current = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : ''
const existing = /^SESSION_SECRET\s*=\s*"?([^"\r\n]*)"?/m.exec(current)

if (existing && existing[1].length >= 32) {
  process.exit(0)
}

const secret = crypto.randomBytes(48).toString('hex')
const line = `SESSION_SECRET="${secret}"`
const next = existing
  ? current.replace(/^SESSION_SECRET\s*=.*$/m, line)
  : `${current}${current && !current.endsWith('\n') ? '\n' : ''}${line}\n`

fs.writeFileSync(envPath, next)
console.log('Created SESSION_SECRET in .env (used to sign login sessions).')

// Exits 0 when the app must be (re)built, 1 when the existing build is up to date.
// Used by start-pharmacy.bat so daily startup skips the slow build step.
import fs from 'fs'
import path from 'path'

const root = process.cwd()
const buildIdPath = path.join(root, '.next', 'BUILD_ID')
const watched = [
  'app',
  'lib',
  'public',
  'prisma/schema.prisma',
  'middleware.ts',
  'next.config.js',
  'tailwind.config.js',
  'postcss.config.js',
  'package.json',
  'package-lock.json',
  '.env',
]
const ignoredFiles = /^(sw\.js|workbox-.*\.js|fallback-.*\.js)$/

if (!fs.existsSync(buildIdPath)) process.exit(0)
const builtAt = fs.statSync(buildIdPath).mtimeMs

function newestChange(target) {
  if (!fs.existsSync(target)) return 0
  const stat = fs.statSync(target)
  if (!stat.isDirectory()) return stat.mtimeMs

  let newest = stat.mtimeMs
  for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
    if (entry.isFile() && ignoredFiles.test(entry.name)) continue
    newest = Math.max(newest, newestChange(path.join(target, entry.name)))
  }
  return newest
}

const changed = watched.some((entry) => newestChange(path.join(root, entry)) > builtAt)
process.exit(changed ? 0 : 1)

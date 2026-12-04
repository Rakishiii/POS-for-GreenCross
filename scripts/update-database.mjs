// Brings the database structure up to date with prisma/schema.prisma without losing data.
// Used by update-pharmacy.bat. Run it only while the POS server is stopped.
//
// 1. Saves a full snapshot to backups/before-update-<date-time>.sqlite.
// 2. Updates the structure:
//    - normal case (database has migration history): prisma migrate deploy
//    - database created with "prisma db push" (no history) or brand new: prisma db push,
//      which refuses any change that would delete data, then records the migrations as applied
// 3. Checks the database now matches the schema exactly.
import fs from 'fs'
import path from 'path'
import { spawnSync } from 'child_process'
import { PrismaClient } from '@prisma/client'

const root = process.cwd()
try { process.loadEnvFile(path.join(root, '.env')) } catch {}

const prismaCli = path.join(root, 'node_modules', 'prisma', 'build', 'index.js')
const schemaPath = path.join(root, 'prisma', 'schema.prisma')
const migrationsDir = path.join(root, 'prisma', 'migrations')

function fail(message) {
  console.error(`\n[update-db] STOPPED: ${message}`)
  process.exit(1)
}

function prisma(args, { allowFail = false, quiet = false } = {}) {
  const result = spawnSync(process.execPath, [prismaCli, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: process.env,
  })
  const output = `${result.stdout || ''}${result.stderr || ''}`.trim()
  if (!quiet && output) console.log(output.split('\n').map((line) => `    ${line}`).join('\n'))
  if (result.status !== 0 && result.status !== 2 && !allowFail) {
    fail(`"prisma ${args[0]} ${args[1] || ''}" failed. Your data was not changed by this step; the backup is in the backups folder.`)
  }
  return { status: result.status, output }
}

function localStamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`
}

const databaseUrl = process.env.DATABASE_URL || ''
if (!databaseUrl.startsWith('file:')) fail('DATABASE_URL in .env must point to the SQLite file (run: node scripts/ensure-env.mjs).')
if (!fs.existsSync(prismaCli)) fail('Prisma is not installed. Run "npm install" first.')

// SQLite paths in DATABASE_URL are relative to the prisma folder.
const dbPath = path.resolve(path.join(root, 'prisma'), databaseUrl.slice('file:'.length))
const absoluteUrl = `file:${dbPath.replace(/\\/g, '/')}`
const migrationNames = fs
  .readdirSync(migrationsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort()

console.log(`[update-db] Database: ${dbPath}`)

const client = new PrismaClient({ datasources: { db: { url: absoluteUrl } } })
let tables = []
let failedMigrations = []
let hasHistory = false

try {
  const dbExists = fs.existsSync(dbPath) && fs.statSync(dbPath).size > 0
  if (dbExists) {
    // 1. Snapshot first, before anything can change.
    const backupDir = path.resolve(root, process.env.BACKUP_DIR || 'backups')
    fs.mkdirSync(backupDir, { recursive: true })
    const snapshot = path.join(backupDir, `before-update-${localStamp()}.sqlite`)
    await client.$executeRawUnsafe(`VACUUM INTO '${snapshot.replace(/'/g, "''")}'`)
    console.log(`[update-db] Backup saved: ${snapshot}`)

    const rows = await client.$queryRawUnsafe(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
    )
    tables = rows.map((row) => row.name)
    hasHistory = tables.includes('_prisma_migrations')
    if (hasHistory) {
      failedMigrations = await client.$queryRawUnsafe(
        'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL'
      )
    }

    const counts = []
    for (const table of ['Medicine', 'Batch', 'Sale', 'User']) {
      if (tables.includes(table)) {
        const [row] = await client.$queryRawUnsafe(`SELECT COUNT(*) AS c FROM "${table}"`)
        counts.push(`${table}: ${Number(row.c)}`)
      }
    }
    if (counts.length) console.log(`[update-db] Records before update: ${counts.join(', ')}`)
  } else {
    console.log('[update-db] No database yet: a new empty one will be created.')
  }
} finally {
  await client.$disconnect()
}

const userTables = tables.filter((name) => name !== '_prisma_migrations')

if (failedMigrations.length > 0) {
  fail(
    `A previous update did not finish (${failedMigrations.map((m) => m.migration_name).join(', ')}). ` +
      'Nothing was changed. Ask for help before continuing.'
  )
}

// 2. Update the structure.
if (hasHistory) {
  console.log('[update-db] Applying new migrations...')
  prisma(['migrate', 'deploy'])
} else {
  console.log(
    userTables.length === 0
      ? '[update-db] Creating the database structure...'
      : '[update-db] Database has no migration history (made with "db push"). Updating structure safely...'
  )
  // Without --accept-data-loss, db push stops instead of dropping data.
  const push = prisma(['db', 'push', '--skip-generate'], { allowFail: true })
  if (push.status !== 0) {
    fail('The structure change would delete data, so nothing was applied. Ask for help before continuing.')
  }
  console.log('[update-db] Recording migration history...')
  for (const name of migrationNames) {
    prisma(['migrate', 'resolve', '--applied', name], { quiet: true })
  }
}

// 3. Verify: the database must now match the schema exactly.
const diff = prisma(
  ['migrate', 'diff', '--from-url', absoluteUrl, '--to-schema-datamodel', schemaPath, '--exit-code'],
  { allowFail: true, quiet: true }
)
if (diff.status === 2) {
  console.log('[update-db] Small differences remain; aligning them safely...')
  const push = prisma(['db', 'push', '--skip-generate'], { allowFail: true })
  const recheck = prisma(
    ['migrate', 'diff', '--from-url', absoluteUrl, '--to-schema-datamodel', schemaPath, '--exit-code'],
    { allowFail: true, quiet: true }
  )
  if (push.status !== 0 || recheck.status !== 0) {
    fail('The database still differs from what the app expects. Your backup is in the backups folder.')
  }
} else if (diff.status !== 0) {
  fail(`Could not verify the database structure.\n${diff.output}`)
}

const verify = new PrismaClient({ datasources: { db: { url: absoluteUrl } } })
try {
  const counts = []
  for (const table of ['Medicine', 'Batch', 'Sale', 'User']) {
    const [row] = await verify.$queryRawUnsafe(`SELECT COUNT(*) AS c FROM "${table}"`)
    counts.push(`${table}: ${Number(row.c)}`)
  }
  console.log(`[update-db] Records after update:  ${counts.join(', ')}`)
} finally {
  await verify.$disconnect()
}

console.log('[update-db] Database is up to date.')

// Turns on SQLite WAL mode: sales can be saved while other phones read without blocking.
// The setting is stored inside the database file, so this only changes something the first time.
// Runs before "npm start"; it must run while the server is stopped.
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

try {
  const [before] = await prisma.$queryRawUnsafe('PRAGMA journal_mode')
  if (String(before?.journal_mode).toLowerCase() === 'wal') {
    console.log('[db] WAL mode already on.')
  } else {
    const [after] = await prisma.$queryRawUnsafe('PRAGMA journal_mode = WAL')
    console.log(`[db] Journal mode: ${before?.journal_mode} -> ${after?.journal_mode}`)
  }
} catch (error) {
  // Never block startup over this; the app works in either mode.
  console.warn('[db] Could not enable WAL mode:', error?.message || error)
} finally {
  await prisma.$disconnect()
}

import fs from 'fs'
import path from 'path'
import { spawnSync } from 'child_process'

const root = process.cwd()
const prismaClientIndex = path.join(root, 'node_modules', '.prisma', 'client', 'index.js')
const clientPackageIndex = path.join(root, 'node_modules', '@prisma', 'client', 'index.js')
const schemaPath = path.join(root, 'prisma', 'schema.prisma')
const forceGenerate = process.env.FORCE_PRISMA_GENERATE === '1'

function exists(filePath) {
  return fs.existsSync(filePath)
}

function isSchemaNewerThanClient() {
  if (!exists(schemaPath) || !exists(prismaClientIndex)) return false
  return fs.statSync(schemaPath).mtimeMs > fs.statSync(prismaClientIndex).mtimeMs
}

function runPrismaGenerate() {
  const prismaBin = path.join(
    root,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'prisma.cmd' : 'prisma'
  )

  const command = exists(prismaBin) ? prismaBin : process.platform === 'win32' ? 'npx.cmd' : 'npx'
  const args = exists(prismaBin) ? ['generate'] : ['prisma', 'generate']
  const result = spawnSync(command, args, { stdio: 'inherit' })

  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

if (!forceGenerate && exists(prismaClientIndex) && exists(clientPackageIndex)) {
  console.log('[prebuild] Prisma Client already exists; skipping prisma generate to avoid Windows DLL locks.')

  if (isSchemaNewerThanClient()) {
    console.log('[prebuild] Note: prisma/schema.prisma is newer than the generated client.')
    console.log('[prebuild] If you changed the Prisma schema, stop the running app and run: npm run prisma:generate')
  }

  process.exit(0)
}

runPrismaGenerate()

import fs from 'fs'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/server-auth'
import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const runtime = 'nodejs'

const execFileAsync = promisify(execFile)

function getBackupDir() {
  return process.env.BACKUP_DIR
    ? path.resolve(process.env.BACKUP_DIR)
    : path.join(process.cwd(), 'backups')
}

function listBackupFiles() {
  const backupDir = getBackupDir()
  if (!fs.existsSync(backupDir)) {
    return { backupDir, files: [] as Array<{ name: string; size: number; modifiedAt: Date }> }
  }

  const files = fs.readdirSync(backupDir)
    .map((name) => {
      const fullPath = path.join(backupDir, name)
      const stat = fs.statSync(fullPath)
      return {
        name,
        size: stat.size,
        modifiedAt: stat.mtime,
      }
    })
    .filter((file) => file.size > 0)
    .sort((a, b) => b.modifiedAt.getTime() - a.modifiedAt.getTime())

  return { backupDir, files }
}

export async function GET(request: NextRequest) {
  try {
    const access = requireAdmin(request)
    if (access.response) return access.response

    const { backupDir, files } = listBackupFiles()
    const latestRun = await prisma.backupRun.findFirst({
      orderBy: { started_at: 'desc' },
    })

    return NextResponse.json({
      backupDir,
      files,
      latestFile: files[0] ?? null,
      latestRun,
    })
  } catch (error) {
    console.error('Error loading backups:', error)
    return NextResponse.json({ error: 'Failed to load backup status' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const access = requireAdmin(request)
  if (access.response) return access.response

  const backupDir = getBackupDir()
  const run = await prisma.backupRun.create({
    data: {
      status: 'RUNNING',
      backup_dir: backupDir,
      message: 'Backup started manually',
    },
  })

  try {
    const result = await execFileAsync(process.execPath, ['scripts/backup.mjs'], {
      cwd: process.cwd(),
      timeout: 120000,
      env: {
        ...process.env,
        BACKUP_DIR: backupDir,
        BACKUP_SKIP_RUN_RECORD: '1',
      },
    })

    const output = [result.stdout, result.stderr].filter(Boolean).join('\n').slice(-4000)
    const saved = await prisma.backupRun.update({
      where: { id: run.id },
      data: {
        status: 'COMPLETED',
        finished_at: new Date(),
        message: output || 'Backup completed',
      },
    })

    const { files } = listBackupFiles()
    return NextResponse.json({ success: true, run: saved, latestFile: files[0] ?? null })
  } catch (error: any) {
    const message = String(error?.stderr || error?.stdout || error?.message || 'Backup failed').slice(-4000)
    const saved = await prisma.backupRun.update({
      where: { id: run.id },
      data: {
        status: 'FAILED',
        finished_at: new Date(),
        message,
      },
    })

    return NextResponse.json({ error: 'Backup failed', run: saved }, { status: 500 })
  }
}

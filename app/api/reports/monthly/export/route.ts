import fs from 'fs'
import path from 'path'
import zlib from 'zlib'
import { getAuditActorLabel } from '@/lib/audit'
import { getBackupDir } from '@/lib/backup-path'
import { prisma } from '@/lib/prisma'
import { loadMonthlySalesReport, parseMonthRange } from '@/lib/sales-report'
import { requireAdmin } from '@/lib/server-auth'
import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  const access = await requireAdmin(request)
  if (access.response) return access.response

  try {
    const body = await request.json().catch(() => ({}))
    const range = parseMonthRange(typeof body.month === 'string' ? body.month : null)
    if (!range.ok) {
      return NextResponse.json({ error: range.error }, { status: 400 })
    }

    const currentMonthStart = new Date()
    currentMonthStart.setDate(1)
    currentMonthStart.setHours(0, 0, 0, 0)
    if (range.end > currentMonthStart) {
      return NextResponse.json(
        { error: 'Only completed months can be archived.' },
        { status: 400 }
      )
    }

    const result = await loadMonthlySalesReport(range.month)
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: 400 })
    }

    const backupDir = getBackupDir()
    fs.mkdirSync(backupDir, { recursive: true })

    const fileName = `sales-archive-${range.month}.json.gz`
    const filePath = path.join(backupDir, fileName)
    const archive = {
      format: 'pharmacy-pos-monthly-sales-archive-v1',
      generatedAt: new Date(),
      generatedBy: {
        id: access.actor.id,
        name: access.actor.name,
        role: access.actor.role,
      },
      report: result.report,
      sales: result.sales,
    }
    const compressed = zlib.gzipSync(Buffer.from(JSON.stringify(archive, null, 2), 'utf8'))
    fs.writeFileSync(filePath, compressed)

    await prisma.medicineAuditLog.create({
      data: {
        medicine_name: `Monthly sales archive ${range.month}`,
        action: 'EXPORT',
        user_type: getAuditActorLabel(request),
        changes: JSON.stringify({
          month: range.month,
          file: fileName,
          completed_transactions: result.report.completedTransactions,
          voided_transactions: result.report.voidedTransactions,
          records_deleted: 0,
        }),
      },
    })

    return NextResponse.json({
      success: true,
      file: {
        name: fileName,
        size: compressed.length,
        location: backupDir,
      },
    })
  } catch (error) {
    console.error('Error exporting monthly sales archive:', error)
    return NextResponse.json({ error: 'Failed to export monthly sales archive' }, { status: 500 })
  }
}

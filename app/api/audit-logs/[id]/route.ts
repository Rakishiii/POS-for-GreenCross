import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params
    const logId = parseInt(id)

    if (!Number.isInteger(logId)) {
      return NextResponse.json({ error: 'Invalid log id' }, { status: 400 })
    }

    const result = await prisma.medicineAuditLog.deleteMany({
      where: { id: logId }
    })

    if (result.count === 0) {
      return NextResponse.json({ error: 'Audit log not found' }, { status: 404 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting audit log:', error)
    return NextResponse.json({ error: 'Failed to delete log' }, { status: 500 })
  }
}

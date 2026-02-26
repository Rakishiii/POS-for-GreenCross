import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params
    const logId = parseInt(id)

    await prisma.medicineAuditLog.delete({
      where: { id: logId }
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error deleting audit log:', error)
    return NextResponse.json({ error: 'Failed to delete log' }, { status: 500 })
  }
}

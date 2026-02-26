import { prisma } from '@/lib/prisma'
import { NextResponse } from 'next/server'

export async function GET() {
  try {
    const logs = await prisma.medicineAuditLog.findMany({
      orderBy: {
        timestamp: 'desc'
      },
      take: 100 // last 100 logs
    })

    return NextResponse.json(logs)
  } catch (error) {
    console.error('Error fetching audit logs:', error)
    return NextResponse.json({ error: 'Failed to fetch logs' }, { status: 500 })
  }
}

export async function DELETE() {
  try {
    await prisma.medicineAuditLog.deleteMany({})
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error clearing audit logs:', error)
    return NextResponse.json({ error: 'Failed to clear logs' }, { status: 500 })
  }
}

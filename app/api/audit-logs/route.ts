import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'
import { requireMinimumRole } from '@/lib/server-auth'
import { buildPaginationMeta, parsePagination } from '@/lib/pagination'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: NextRequest) {
  try {
    // Cashiers don't see the audit log (drawer counts, voids, who changed what).
    const access = await requireMinimumRole(request, 'Pharmacist')
    if (access.response) return access.response
    const { searchParams } = new URL(request.url)
    const { page, limit } = parsePagination(searchParams)
    const action = searchParams.get('action')?.trim() || ''
    const where = action && action !== 'ALL' ? { action } : {}
    const [total, actionCounts] = await Promise.all([
      prisma.medicineAuditLog.count({ where }),
      prisma.medicineAuditLog.groupBy({
        by: ['action'],
        _count: { _all: true },
      }),
    ])
    const pagination = buildPaginationMeta(total, page, limit)
    const logs = await prisma.medicineAuditLog.findMany({
      where,
      orderBy: {
        timestamp: 'desc'
      },
      skip: (pagination.page - 1) * limit,
      take: limit,
    })

    const counts = actionCounts.reduce<Record<string, number>>((result, entry) => {
      result[entry.action] = entry._count._all
      return result
    }, {})

    const response = NextResponse.json({
      items: logs,
      pagination,
      counts: {
        ALL: actionCounts.reduce((sum, entry) => sum + entry._count._all, 0),
        ...counts,
      },
    })
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
    return response
  } catch (error) {
    console.error('Error fetching audit logs:', error)
    return NextResponse.json({ error: 'Failed to fetch logs' }, { status: 500 })
  }
}

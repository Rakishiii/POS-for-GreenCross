import { loadMonthlySalesReport } from '@/lib/sales-report'
import { requireManager } from '@/lib/server-auth'
import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function GET(request: NextRequest) {
  try {
    const access = await requireManager(request)
    if (access.response) return access.response

    const { searchParams } = new URL(request.url)
    const result = await loadMonthlySalesReport(searchParams.get('month'))
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: 400 })
    }

    return NextResponse.json({ report: result.report })
  } catch (error) {
    console.error('Error loading monthly sales report:', error)
    return NextResponse.json({ error: 'Failed to load monthly sales report' }, { status: 500 })
  }
}

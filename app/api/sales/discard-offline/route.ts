import { prisma } from '@/lib/prisma'
import { getAuditActorLabel } from '@/lib/audit'
import { requireAdmin } from '@/lib/server-auth'
import { productLabel } from '@/lib/product-label'
import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

// The server may run in UTC; the store reads times in Manila, e.g. "Dec 9, 2026, 5:37 PM".
const madeAtFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Manila',
  dateStyle: 'medium',
  timeStyle: 'short',
})

/**
 * Logs an Admin throwing away a sale that was saved on a device and never recorded.
 * The device deletes its copy only after this succeeds, so every discard is in the audit log.
 */
export async function POST(request: NextRequest) {
  try {
    const access = await requireAdmin(request)
    if (access.response) return access.response

    const body = await request.json().catch(() => null)
    const sale = body?.sale
    if (!sale || typeof body?.client_id !== 'string') {
      return NextResponse.json({ error: 'Missing sale details.' }, { status: 400 })
    }
    // A sale the server already recorded must be voided in Sales history instead.
    const recorded = await prisma.sale.findUnique({ where: { client_id: body.client_id }, select: { id: true } })
    if (recorded) {
      return NextResponse.json({ error: `This sale was already recorded as receipt #${recorded.id}. Void it in Sales history.`, saleId: recorded.id }, { status: 409 })
    }

    const items: { medicine_id: number; quantity: number }[] = Array.isArray(sale.items) ? sale.items : []
    // Names are saved into the entry so it still reads right after a product is renamed or deleted.
    const ids = items.map((item) => Number(item.medicine_id)).filter(Number.isInteger)
    const medicines = await prisma.medicine.findMany({
      where: { id: { in: ids } },
      select: { id: true, medicine_name: true, strength: true, dosage_form: true },
    })
    const nameById = new Map(medicines.map((medicine) => [medicine.id, productLabel(medicine)]))
    const madeAt = typeof body.made_at === 'string' ? new Date(body.made_at) : null
    await prisma.medicineAuditLog.create({
      data: {
        medicine_id: null,
        medicine_name: 'Saved offline sale (never sent)',
        action: 'DELETE',
        user_type: getAuditActorLabel(request),
        changes: JSON.stringify({
          made_at: { old: madeAt && !Number.isNaN(madeAt.getTime()) ? madeAtFormatter.format(madeAt) : '', new: 'deleted' },
          staff: { old: String(sale.pharmacist_name ?? 'Unknown'), new: 'deleted' },
          total: { old: Number(sale.final_amount) || 0, new: 0 },
          payment: { old: String(sale.payment_method ?? ''), new: 'deleted' },
          items: { old: items.map((item) => `${nameById.get(Number(item.medicine_id)) ?? `Product #${item.medicine_id}`} ×${item.quantity}`).join(', '), new: 'deleted' },
          reason: { old: typeof body.reason === 'string' ? body.reason.slice(0, 200) : '', new: 'deleted' },
        }),
      },
    })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error discarding offline sale:', error)
    return NextResponse.json({ error: 'Failed to log the deleted sale' }, { status: 500 })
  }
}

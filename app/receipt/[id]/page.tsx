import Link from 'next/link'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { isPromotionActive, parsePromotionRule } from '@/lib/promotions'
import { formatCurrency } from '@/lib/format'
import { STORE_NAME } from '@/lib/store'
import PrintButton from '@/app/components/PrintButton'
import { variantLabel } from '@/lib/product-label'
import ReceiptSizeMemory, { RECEIPT_SIZE_COOKIE } from './ReceiptSizeMemory'

export const dynamic = 'force-dynamic'

type ReceiptSize = 'mini' | 'small' | 'large'

const SIZES: Record<ReceiptSize, { label: string; width: string; padding: string; font: string; fontSize: string; page: string; pageMargin: string }> = {
  mini: { label: '58mm', width: '58mm', padding: '3mm', font: "'Courier New', monospace", fontSize: '8.5pt', page: 'auto', pageMargin: '0' },
  small: { label: '80mm', width: '80mm', padding: '5mm', font: "'Courier New', monospace", fontSize: '10pt', page: 'auto', pageMargin: '0' },
  large: { label: 'A4', width: '100%', padding: '0', font: "'Segoe UI', Arial, sans-serif", fontSize: '11pt', page: 'A4', pageMargin: '12mm' },
}

function parseSize(value: string | undefined): ReceiptSize | null {
  return value === 'mini' || value === 'small' || value === 'large' ? value : null
}

function pluralUnits(count: number) {
  return `${count} unit${count === 1 ? '' : 's'}`
}

export default async function ReceiptPage({
  params,
  searchParams,
}: {
  params: { id: string }
  searchParams?: { size?: string; print?: string }
}) {
  const saleId = Number.parseInt(params.id, 10)
  if (!Number.isInteger(saleId)) notFound()

  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    include: {
      user: { select: { name: true } },
      items: { include: { medicine: { select: { medicine_name: true, strength: true, dosage_form: true, generic_name: true } } } },
    },
  })
  if (!sale) notFound()

  const requestedSize = parseSize(searchParams?.size)
  const size: ReceiptSize = requestedSize ?? parseSize(cookies().get(RECEIPT_SIZE_COOKIE)?.value) ?? 'small'
  const layout = SIZES[size]
  const isLarge = size === 'large'
  const isVoided = sale.status === 'VOIDED'
  const autoPrint = searchParams?.print === '1'

  // Promo labels for lines that handed over free units (one query for the whole receipt).
  const promoBatchIds = sale.items
    .filter((item) => item.batch_id && item.stock_quantity > item.quantity)
    .map((item) => item.batch_id as number)
  const promoTargets = promoBatchIds.length
    ? await prisma.promotionTarget.findMany({
        where: { batch_id: { in: promoBatchIds }, promotion: { type: 'bogo' } },
        select: { batch_id: true, promotion: { select: { rule: true, active: true, start_date: true, end_date: true } } },
      })
    : []
  const bogoByBatch = new Map<number, string>()
  for (const target of promoTargets) {
    if (bogoByBatch.has(target.batch_id) && !isPromotionActive(target.promotion)) continue
    const rule = parsePromotionRule(target.promotion.rule)
    const buy = Number(rule.buyQuantity || 1)
    const get = Number(rule.getQuantity || 1)
    bogoByBatch.set(target.batch_id, buy === 1 && get === 1 ? 'B1T1' : `BOGO ${buy}+${get}`)
  }

  const promoLabel = (item: (typeof sale.items)[number]) => {
    const extra = item.stock_quantity - item.quantity
    if (extra <= 0) return null
    const code = item.batch_id ? bogoByBatch.get(item.batch_id) : null
    return code ? `Promo: ${code} (+${pluralUnits(extra)})` : `Promo: +${pluralUnits(extra)}`
  }

  // A product sold from several batches prints as one line with the total quantity.
  // Lines merge only when price and discount match; promo lines stay apart (their free units are per batch).
  const printedLines: { item: (typeof sale.items)[number]; quantity: number; promo: string | null }[] = []
  const lineByKey = new Map<string, (typeof printedLines)[number]>()
  for (const item of sale.items) {
    const promo = promoLabel(item)
    const key = `${item.medicine_id}|${item.price}|${item.discount_percent}|${item.original_price}`
    const existing = promo ? undefined : lineByKey.get(key)
    if (existing) {
      existing.quantity += item.quantity
      continue
    }
    const line = { item, quantity: item.quantity, promo }
    printedLines.push(line)
    if (!promo) lineByKey.set(key, line)
  }

  const receiptNo = String(sale.id).padStart(6, '0')
  const saleDate = new Date(sale.sale_date)

  return (
    <div>
      <style>{`
        @media print {
          @page { size: ${layout.page}; margin: ${layout.pageMargin}; }
          #printable-receipt {
            width: ${layout.width} !important;
            max-width: ${layout.width} !important;
            margin: 0 !important;
            padding: ${layout.padding} !important;
            font-family: ${layout.font} !important;
            font-size: ${layout.fontSize} !important;
            border: none !important;
            border-radius: 0 !important;
            box-shadow: none !important;
          }
          #printable-receipt .text-xs, #printable-receipt .text-sm { font-size: inherit !important; }
          #printable-receipt .text-\\[10px\\] { font-size: 0.85em !important; }
          #printable-receipt * { color: #000 !important; }
        }
      `}</style>
      {requestedSize && <ReceiptSizeMemory size={requestedSize} />}

      <div className={`mx-auto p-4 print:p-0 ${isLarge ? 'max-w-3xl' : size === 'mini' ? 'max-w-[240px]' : 'max-w-xs'}`}>
        <div className="no-print mb-3 space-y-2">
          <div className="flex flex-wrap gap-2">
            <PrintButton autoPrint={autoPrint} label={`Print ${layout.label}`} className="btn-primary" />
            <Link href="/pos" className="btn-secondary">
              New Sale
            </Link>
            <Link href="/sales" className="btn-secondary">
              Sales History
            </Link>
          </div>
          <div className="flex items-center gap-1 text-xs text-slate-600">
            <span className="mr-1 font-semibold">Paper:</span>
            {(Object.keys(SIZES) as ReceiptSize[]).map((key) => (
              <Link
                key={key}
                href={`/receipt/${sale.id}?size=${key}`}
                replace
                className={`rounded-md px-2.5 py-1 font-semibold ${
                  key === size ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {SIZES[key].label}
              </Link>
            ))}
          </div>
        </div>

        <div
          id="printable-receipt"
          data-print-size={size}
          className={`rounded-lg border border-slate-200 bg-white shadow-sm ${isLarge ? 'p-8 text-sm' : 'p-4 font-mono text-xs'}`}
        >
          <div className={`mb-3 border-b border-dashed pb-2 ${isLarge ? 'text-left' : 'text-center'}`}>
            <div className={isLarge ? 'flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between' : ''}>
              <div>
                <div className={isLarge ? 'text-2xl font-bold text-slate-900' : 'text-sm font-bold'}>{STORE_NAME}</div>
                {isLarge && <div className="mt-1 text-sm font-semibold text-slate-600">Sales proof copy</div>}
              </div>
              <div className={isLarge ? 'text-sm text-slate-600 sm:text-right' : ''}>
                <div>Receipt: {receiptNo}</div>
                <div>{saleDate.toLocaleDateString('en-PH')}</div>
                <div>{saleDate.toLocaleTimeString('en-PH')}</div>
              </div>
            </div>
            {isVoided && <div className="mt-1 text-xs font-bold text-red-700">VOIDED RECEIPT</div>}
            {isVoided && sale.void_reason && <div className="mt-1 text-[10px] text-red-700">Reason: {sale.void_reason}</div>}
          </div>

          <div className="mb-2 border-b border-dashed pb-2">
            <table className={`w-full ${isLarge ? 'text-sm' : 'text-xs'}`}>
              {isLarge && (
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                    <th className="py-2">Item</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 text-right">Price</th>
                    <th className="py-2 text-right">Subtotal</th>
                  </tr>
                </thead>
              )}
              <tbody>
                {printedLines.map(({ item, quantity, promo }) => {
                  return (
                    <tr key={item.id} className="align-top">
                      <td className="py-1 pr-2">
                        <div className="font-semibold">{item.medicine.medicine_name}</div>
                        {(item.medicine.generic_name || variantLabel(item.medicine)) && (
                          <div className="text-slate-600">{[item.medicine.generic_name, variantLabel(item.medicine)].filter(Boolean).join(', ')}</div>
                        )}
                        {item.discount_percent > 0 && (
                          <div className="mt-0.5 text-[10px] text-blue-700">
                            Less {item.discount_percent}% from {formatCurrency(item.original_price)}
                          </div>
                        )}
                        {promo && <div className="mt-0.5 text-[10px] text-emerald-700">{promo}</div>}
                      </td>
                      {isLarge ? (
                        <>
                          <td className="whitespace-nowrap py-1 text-right">{quantity}</td>
                          <td className="whitespace-nowrap py-1 text-right">{formatCurrency(item.price)}</td>
                          <td className="whitespace-nowrap py-1 text-right font-bold">{formatCurrency(quantity * item.price)}</td>
                        </>
                      ) : (
                        <td className="whitespace-nowrap py-1 text-right">
                          <div>
                            {quantity} x {formatCurrency(item.price)}
                          </div>
                          <div className="font-bold">{formatCurrency(quantity * item.price)}</div>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="mb-2 space-y-1 border-b border-dashed pb-2 text-xs">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{formatCurrency(sale.total_amount)}</span>
            </div>
            {sale.discount_amount > 0 && (
              <div className="flex justify-between text-red-600">
                <span>Discount</span>
                <span>-{formatCurrency(sale.discount_amount)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-dashed pt-1 text-sm font-bold">
              <span>Total</span>
              <span>{formatCurrency(sale.final_amount)}</span>
            </div>
          </div>

          <div className={`space-y-1 text-xs ${isLarge ? 'text-left' : 'text-center'}`}>
            {sale.customer_name && (
              <div>
                <div className="text-slate-600">Customer</div>
                <div className="font-semibold">{sale.customer_name}</div>
              </div>
            )}
            {sale.prescription_reference && (
              <div>
                <div className="text-slate-600">Prescription</div>
                <div className="font-semibold">{sale.prescription_reference}</div>
                {sale.prescription_patient && <div className="text-[10px] text-slate-600">Patient: {sale.prescription_patient}</div>}
                {sale.prescription_doctor && <div className="text-[10px] text-slate-600">Doctor: {sale.prescription_doctor}</div>}
              </div>
            )}
            <div>
              <div className="text-slate-600">Payment</div>
              <div className="font-semibold">{sale.payment_method}</div>
              {sale.payment_reference && <div className="text-[10px] text-slate-600">Ref no. {sale.payment_reference}</div>}
              {sale.amount_received !== null && (
                <div className="text-[10px] text-slate-600">
                  Received {formatCurrency(sale.amount_received)}, change {formatCurrency(sale.change_amount ?? 0)}
                </div>
              )}
            </div>
            {sale.senior_pwd_name && (
              <div>
                <div className="text-slate-600">Senior/PWD</div>
                <div className="font-semibold">{sale.senior_pwd_name}</div>
                {sale.senior_pwd_id && <div className="text-[10px] text-slate-600">ID no. {sale.senior_pwd_id}</div>}
              </div>
            )}
            <div>
              <div className="text-slate-600">Sold by</div>
              <div className="font-semibold">{sale.user?.name || sale.pharmacist_name}</div>
            </div>
            <hr className="border-dashed" />
            <div className={`space-y-1 text-slate-500 ${isLarge ? 'text-center' : ''}`}>
              <div>Thank you for your purchase.</div>
              <div>Receipt: {receiptNo}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

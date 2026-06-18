import Link from 'next/link'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import PrintButton from './PrintButton'

type SaleItemWithMedicine = {
  id: number
  quantity: number
  stock_quantity: number
  original_price: number
  discount_percent: number
  price: number
  batch_id: number | null
  medicine: {
    medicine_name: string
    strength: string | null
  }
}

type ItemPromoSummary = {
  label: string
  extraUnits: number
}

async function getSale(id: number) {
  const sale = await prisma.sale.findUnique({
    where: { id },
    include: {
      user: true,
      items: {
        include: {
          medicine: true,
        },
      },
    },
  })

  if (!sale) {
    notFound()
  }

  return sale
}

async function getItemPromoSummary(item: SaleItemWithMedicine): Promise<ItemPromoSummary | null> {
  const extraUnits = Math.max(item.stock_quantity - item.quantity, 0)
  if (extraUnits <= 0) {
    return null
  }

  if (!item.batch_id) {
    return {
      label: `Promo: +${extraUnits} unit${extraUnits === 1 ? '' : 's'}`,
      extraUnits,
    }
  }

  const batch = await prisma.batch.findUnique({
    where: { id: item.batch_id },
    include: {
      promotions: {
        include: {
          promotion: true,
        },
      },
    },
  })

  const activePromotion = batch?.promotions.find((target) => target.promotion?.active)
    ?.promotion

  if (activePromotion?.type === 'bogo') {
    const rule = activePromotion.rule ? JSON.parse(activePromotion.rule) : null
    const buyQuantity = Number(rule?.buyQuantity || 1)
    const getQuantity = Number(rule?.getQuantity || 1)
    const promoCode = buyQuantity === 1 && getQuantity === 1 ? 'B1T1' : `BOGO ${buyQuantity}+${getQuantity}`

    return {
      label: `Promo: ${promoCode} (+${extraUnits} unit${extraUnits === 1 ? '' : 's'})`,
      extraUnits,
    }
  }

  return {
    label: `Promo: +${extraUnits} unit${extraUnits === 1 ? '' : 's'}`,
    extraUnits,
  }
}

export default async function ReceiptPage({
  params,
  searchParams,
}: {
  params: { id: string }
  searchParams?: { size?: string; print?: string }
}) {
  const sale = await getSale(parseInt(params.id))
  const saleStatus = (sale as any).status ?? 'COMPLETED'
  const isVoided = saleStatus === 'VOIDED'
  const receiptSize = searchParams?.size === 'large' ? 'large' : 'small'
  const autoPrint = searchParams?.print === '1'
  const isLargeReceipt = receiptSize === 'large'
  const formatCurrency = (value: number) =>
    new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value)

  const promoSummaries = await Promise.all(
    sale.items.map(async (item) => [item.id, await getItemPromoSummary(item as SaleItemWithMedicine)] as const)
  )
  const promoSummaryMap = new Map(promoSummaries)

  return (
    <div>
      <style>{`
        @media print {
          body { margin: 0; padding: 0; }
          #printable-receipt {
            width: ${isLargeReceipt ? '190mm' : '80mm'} !important;
            max-width: ${isLargeReceipt ? '190mm' : '80mm'} !important;
            margin: 0 !important;
            padding: ${isLargeReceipt ? '12mm' : '8mm'} !important;
            font-family: ${isLargeReceipt ? "'Segoe UI', Arial, sans-serif" : "'Courier New', monospace"} !important;
            font-size: ${isLargeReceipt ? '11pt' : '10pt'} !important;
            box-shadow: none !important;
            border-radius: 0 !important;
          }
          @page {
            size: ${isLargeReceipt ? 'A4' : 'auto'};
            margin: ${isLargeReceipt ? '12mm' : '0'};
          }
          .no-print { display: none !important; }
          table { width: 100%; }
          th, td { padding: 2pt 0; }
        }
      `}</style>

      <div className={`mx-auto p-4 print:p-0 ${isLargeReceipt ? 'max-w-3xl' : 'max-w-xs'}`}>
        <div className="no-print mb-3 flex flex-wrap gap-2">
          <PrintButton
            autoPrint={autoPrint}
            label={isLargeReceipt ? 'Print Large Copy' : 'Print Small Receipt'}
          />
          <Link
            href={`/receipt/${sale.id}?size=${isLargeReceipt ? 'small' : 'large'}`}
            className="btn-secondary"
          >
            {isLargeReceipt ? 'View small' : 'View large'}
          </Link>
          <Link href="/sales" className="btn-secondary">
            Sales History
          </Link>
          <Link href="/pos" className="btn-secondary">
            New Sale
          </Link>
        </div>

        <div
          id="printable-receipt"
          data-print-size={receiptSize}
          className={`rounded-lg border border-slate-200 bg-white shadow-sm print:rounded-none print:border-none print:shadow-none ${
            isLargeReceipt ? 'p-8 text-sm' : 'p-5 font-mono text-xs'
          }`}
        >
          <div className={`mb-3 border-b border-dashed pb-2 ${isLargeReceipt ? 'text-left' : 'text-center'}`}>
            <div className={isLargeReceipt ? 'flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between' : ''}>
              <div>
                <div className={isLargeReceipt ? 'text-2xl font-bold text-slate-900' : 'text-sm font-bold'}>
                  GreenCross Pharmacy
                </div>
                <div className={isLargeReceipt ? 'mt-1 text-sm font-semibold text-slate-600' : 'hidden'}>
                  Sales proof copy
                </div>
              </div>
              <div className={isLargeReceipt ? 'text-sm text-slate-600 sm:text-right' : ''}>
                <div>Receipt: {String(sale.id).padStart(6, '0')}</div>
                <div>
                  {new Date(sale.sale_date).toLocaleDateString('en-PH')}
                </div>
                <div>
                  {new Date(sale.sale_date).toLocaleTimeString('en-PH')}
                </div>
              </div>
            </div>
            {isVoided && (
              <div className="mt-1 text-xs font-bold text-red-700">VOIDED RECEIPT</div>
            )}
            {isVoided && (sale as any).void_reason && (
              <div className="mt-1 text-[10px] text-red-700">
                Reason: {(sale as any).void_reason}
              </div>
            )}
          </div>

          <div className="mb-2 border-b border-dashed pb-2">
            <table className={`w-full ${isLargeReceipt ? 'text-sm' : 'text-xs'}`}>
              {isLargeReceipt && (
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                    <th className="py-2">Medicine</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 text-right">Price</th>
                    <th className="py-2 text-right">Subtotal</th>
                  </tr>
                </thead>
              )}
              <tbody>
                {sale.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-1">
                      <div className={`${isLargeReceipt ? '' : 'max-w-[140px] truncate'} font-semibold`}>
                        {item.medicine.medicine_name}
                      </div>
                      <div className="text-slate-600">{item.medicine.strength}</div>
                      {item.discount_percent > 0 && (
                        <div className="mt-0.5 text-[10px] text-blue-700">
                          Line discount: {item.discount_percent}% off from {formatCurrency(item.original_price)}
                        </div>
                      )}
                      {promoSummaryMap.get(item.id) && (
                        <div className="mt-0.5 text-[10px] text-emerald-700">
                          {promoSummaryMap.get(item.id)?.label}
                        </div>
                      )}
                    </td>
                    {isLargeReceipt ? (
                      <>
                        <td className="whitespace-nowrap py-1 text-right">{item.quantity}</td>
                        <td className="whitespace-nowrap py-1 text-right">{formatCurrency(item.price)}</td>
                        <td className="whitespace-nowrap py-1 text-right font-bold">
                          {formatCurrency(item.quantity * item.price)}
                        </td>
                      </>
                    ) : (
                      <td className="whitespace-nowrap py-1 text-right">
                        <div>
                          {item.quantity} x {formatCurrency(item.price)}
                        </div>
                        <div className="font-bold">{formatCurrency(item.quantity * item.price)}</div>
                      </td>
                    )}
                  </tr>
                ))}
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

          <div className={`space-y-1 text-xs ${isLargeReceipt ? 'text-left' : 'text-center'}`}>
            {sale.customer_name && (
              <div>
                <div className="text-slate-600">Customer</div>
                <div className="font-semibold">{sale.customer_name}</div>
              </div>
            )}
            {(sale as any).prescription_reference && (
              <div>
                <div className="text-slate-600">Prescription</div>
                <div className="font-semibold">{(sale as any).prescription_reference}</div>
                {(sale as any).prescription_patient && (
                  <div className="text-[10px] text-slate-600">Patient: {(sale as any).prescription_patient}</div>
                )}
                {(sale as any).prescription_doctor && (
                  <div className="text-[10px] text-slate-600">Doctor: {(sale as any).prescription_doctor}</div>
                )}
              </div>
            )}
            <div>
              <div className="text-slate-600">Payment</div>
              <div className="font-semibold">{sale.payment_method}</div>
            </div>
            <div>
              <div className="text-slate-600">Sold by</div>
              <div className="font-semibold">{sale.user?.name || sale.pharmacist_name}</div>
            </div>
            <hr className="border-dashed" />
            <div className={`space-y-1 text-slate-500 ${isLargeReceipt ? 'text-center' : ''}`}>
              <div>Thank you for your purchase.</div>
              <div>Receipt: {String(sale.id).padStart(6, '0')}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

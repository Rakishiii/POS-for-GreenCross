import type { Prisma } from '@prisma/client'

/** Filters used by the Inventory screen, the products API and the inventory printout. */
export function buildMedicineWhere(searchParams: URLSearchParams): Prisma.MedicineWhereInput {
  const search = searchParams.get('search')?.trim() || ''
  const productType = searchParams.get('productType')?.trim() || ''
  const classification = searchParams.get('classification')?.trim() || ''
  const category = searchParams.get('category')?.trim() || ''
  const prescription = searchParams.get('prescription')?.trim() || ''

  return {
    is_active: true,
    ...(search
      ? {
          OR: [
            { medicine_name: { contains: search } },
            { generic_name: { contains: search } },
            { generic_names: { contains: search } },
            { category: { contains: search } },
            { product_type: { contains: search } },
          ],
        }
      : {}),
    ...(productType && productType !== 'All' ? { product_type: productType } : {}),
    ...(classification && classification !== 'All' ? { classification } : {}),
    ...(category && category !== 'All' ? { category } : {}),
    ...(prescription === 'Rx' ? { requires_prescription: true } : prescription === 'No Rx' ? { requires_prescription: false } : {}),
  }
}

export function describeMedicineFilters(searchParams: URLSearchParams) {
  const parts: string[] = []
  const search = searchParams.get('search')?.trim()
  if (search) parts.push(`Search "${search}"`)
  for (const [param, label] of [
    ['productType', 'Type'],
    ['classification', 'Class'],
    ['category', 'Category'],
    ['prescription', 'Prescription'],
  ] as const) {
    const value = searchParams.get(param)?.trim()
    if (value && value !== 'All') parts.push(`${label}: ${value}`)
  }
  return parts.length > 0 ? parts.join(', ') : 'All active products'
}

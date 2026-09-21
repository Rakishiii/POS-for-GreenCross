export const PRODUCT_TYPES = [
  'Medicine',
  'Medical Supply',
  'Cosmetic',
  'Herbal',
  'Galenicals',
  'Topical Medicine',
  'Other',
] as const

export type ProductType = (typeof PRODUCT_TYPES)[number]

export const STRENGTH_SIZE_PRODUCT_TYPES: ProductType[] = [
  'Cosmetic',
  'Herbal',
  'Galenicals',
  'Topical Medicine',
  'Other',
]

const LEGACY_PRODUCT_TYPES: Record<string, ProductType> = {
  Perfume: 'Cosmetic',
  Skincare: 'Cosmetic',
  Supplement: 'Herbal',
}

export function normalizeProductType(value: unknown): ProductType | null {
  if (typeof value !== 'string') return null

  const normalized = LEGACY_PRODUCT_TYPES[value] ?? value
  return PRODUCT_TYPES.includes(normalized as ProductType)
    ? (normalized as ProductType)
    : null
}

export function usesStrengthSizeOnly(productType: string) {
  return STRENGTH_SIZE_PRODUCT_TYPES.includes(productType as ProductType)
}

function textValue(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

export function normalizeProductDetails(data: Record<string, unknown>) {
  const productType = normalizeProductType(data.product_type ?? 'Medicine')
  if (!productType) {
    return { error: 'Invalid product type' } as const
  }

  const isMedicine = productType === 'Medicine'
  const strength = textValue(data.strength)

  if (isMedicine && !strength) {
    return { error: 'Strength / size is required' } as const
  }

  if (isMedicine) {
    const classification = textValue(data.classification)
    const category = textValue(data.category)
    const dosageForm = textValue(data.dosage_form)

    if (!classification || !category || !dosageForm) {
      return {
        error: 'Classification, category, and dosage form are required for medicines',
      } as const
    }

    return {
      value: {
        product_type: productType,
        classification,
        category,
        dosage_form: dosageForm,
        strength,
        requires_prescription: data.requires_prescription === true,
      },
    } as const
  }

  return {
    value: {
      product_type: productType,
      classification: 'N/A',
      category: 'Other',
      dosage_form: 'N/A',
      strength: usesStrengthSizeOnly(productType) ? strength || 'N/A' : 'N/A',
      requires_prescription: false,
    },
  } as const
}

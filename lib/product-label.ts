/** Strength and dosage form, e.g. "10mg Tablet". Skips blanks and "N/A" so variants can be told apart. */
export function variantLabel(product: { strength?: string | null; dosage_form?: string | null }) {
  return [product.strength, product.dosage_form]
    .map((value) => (value ?? '').trim())
    .filter((value) => value && value.toUpperCase() !== 'N/A')
    .join(' ')
}

/** Name plus variant, e.g. "QA Biogesic 10mg Tablet". */
export function productLabel(product: { medicine_name: string; strength?: string | null; dosage_form?: string | null }) {
  return [product.medicine_name, variantLabel(product)].filter(Boolean).join(' ')
}

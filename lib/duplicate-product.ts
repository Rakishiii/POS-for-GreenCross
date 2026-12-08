import { prisma } from '@/lib/prisma'

const normalize = (value: unknown) => String(value ?? '').toLowerCase().replace(/\s+/g, '')

/**
 * An active product with the same name, strength and dosage form (ignoring case and spaces),
 * other than excludeId. Used when adding, renaming and restoring products.
 */
export async function findDuplicateProduct(
  product: { medicine_name: unknown; strength: unknown; dosage_form: unknown },
  excludeId?: number | null,
) {
  // SQLite LIKE (Prisma contains) is case-insensitive, so this narrows the rows before the exact compare.
  const candidates = await prisma.medicine.findMany({
    where: {
      is_active: true,
      medicine_name: { contains: String(product.medicine_name ?? '').trim() },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true, medicine_name: true, strength: true, dosage_form: true, quantity_in_stock: true },
  })
  return candidates.find((candidate) =>
    normalize(candidate.medicine_name) === normalize(product.medicine_name) &&
    normalize(candidate.strength) === normalize(product.strength) &&
    normalize(candidate.dosage_form) === normalize(product.dosage_form)
  ) ?? null
}

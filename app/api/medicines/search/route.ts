import { prisma } from '@/lib/prisma'
import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams
  const query = searchParams.get('q')

  if (!query) {
    return NextResponse.json([])
  }

  try {
    const lowerQuery = query.toLowerCase()
    const allMedicines = await prisma.medicine.findMany({
      where: { is_active: true },
      take: 100,
    })

    const normalizeGenericNames = (medicine: any) => {
      if (Array.isArray(medicine.generic_names)) return medicine.generic_names
      if (typeof medicine.generic_names === 'string' && medicine.generic_names.trim()) {
        try {
          const parsed = JSON.parse(medicine.generic_names)
          if (Array.isArray(parsed)) return parsed
        } catch {
          return medicine.generic_names.split(',').map((value: string) => value.trim()).filter(Boolean)
        }
      }
      if (medicine.generic_name) return [medicine.generic_name]
      return []
    }

    const medicines = allMedicines
      .filter((med) => {
        const genericNames = normalizeGenericNames(med)
        return (
          med.medicine_name.toLowerCase().includes(lowerQuery) ||
          (med.generic_name ?? '').toLowerCase().includes(lowerQuery) ||
          genericNames.some((name: string) => (name ?? '').toLowerCase().includes(lowerQuery))
        )
      })
      .slice(0, 10)

    return NextResponse.json(medicines)
  } catch (error) {
    return NextResponse.json({ error: 'Search failed' }, { status: 500 })
  }
}

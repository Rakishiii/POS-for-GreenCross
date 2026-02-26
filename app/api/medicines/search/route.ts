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
      take: 100,
    })
    
    const medicines = allMedicines
      .filter(
        (med) =>
          med.medicine_name.toLowerCase().includes(lowerQuery) ||
          med.generic_name.toLowerCase().includes(lowerQuery)
      )
      .slice(0, 10)

    return NextResponse.json(medicines)
  } catch (error) {
    return NextResponse.json({ error: 'Search failed' }, { status: 500 })
  }
}

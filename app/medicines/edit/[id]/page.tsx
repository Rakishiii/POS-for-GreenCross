import { prisma } from '@/lib/prisma'
import { notFound } from 'next/navigation'
import MedicineForm from '../../MedicineForm'

async function getMedicine(id: number) {
  const medicine = await prisma.medicine.findUnique({
    where: { id },
  })

  if (!medicine) {
    notFound()
  }

  return medicine
}

export default async function EditMedicinePage({
  params,
}: {
  params: { id: string }
}) {
  const medicine = await getMedicine(parseInt(params.id))

  return (
    <div>
      <h1 className="mb-4 text-2xl font-semibold text-slate-900">Edit Medicine</h1>
      <div className="card p-4 sm:p-6">
        <MedicineForm medicine={medicine} />
      </div>
    </div>
  )
}

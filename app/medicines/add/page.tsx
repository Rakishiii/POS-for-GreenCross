import MedicineForm from '../MedicineForm'

export default function AddMedicinePage() {
  return (
    <div>
      <h1 className="mb-4 text-2xl font-semibold text-slate-900">Add Medicine</h1>
      <div className="card p-4 sm:p-6">
        <MedicineForm />
      </div>
    </div>
  )
}

import MedicineForm from '../MedicineForm'

export default function AddMedicinePage() {
  return (
    <div>
      <h1 className="mb-4">Add product</h1>
      <div className="card p-4 sm:p-6">
        <MedicineForm />
      </div>
    </div>
  )
}

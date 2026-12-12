'use client'

import { useRouter } from 'next/navigation'
import { FormEvent, useState, useEffect } from 'react'
import { MAX_STOCK_QUANTITY } from '@/lib/validation'
import ConfirmModal from '@/app/components/ConfirmModal'
import { priceWarnings } from '@/lib/price-warnings'
import { MEDICINE_CATEGORIES, similarCategory } from '@/lib/categories'
import {
  PRODUCT_TYPES,
  normalizeProductType,
  type ProductType,
  usesStrengthSizeOnly,
} from '@/lib/product-types'

type Medicine = {
  id: number
  medicine_name: string
  generic_name?: string | null
  generic_names?: string[] | string | null
  dosage_form: string
  strength: string
  category: string
  classification: string
  product_type: string
  cost_price: number
  selling_price: number
  quantity_in_stock: number
  expiry_date: Date
  reorder_level: number
  requires_prescription: boolean
  supplier_id: number | null
}

const NO_EXPIRY_DATE = '9999-12-31'

type Supplier = {
  id: number
  supplier_name: string
}

const CATEGORIES_BY_TYPE: Record<string, string[]> = {
  Medicine: MEDICINE_CATEGORIES,
  Other: ['Other'],
}

const DOSAGE_FORMS = ['Tablet', 'Capsule', 'Syrup', 'Suspension', 'Injection', 'Cream', 'Drops', 'Powder', 'Liquid', 'Spray', 'Lotion']

const GENERIC_STRENGTH_OPTIONS = ['250mg', '500mg', '1000mg', '100mg', '200mg', '2.5mg', '10mg', '25mg', '50mg', '1g', '5g']

const LIQUID_STRENGTH_OPTIONS = ['30mL', '60mL', '100mL', '120mL', '250mL', '500mL', '1L']

const TOPICAL_STRENGTH_OPTIONS = ['15g', '30g', '50g', '100g', '120g', '200g', '30mL', '60mL']

const INJECTION_STRENGTH_OPTIONS = ['1mL', '2mL', '5mL', '10mL']

const POWDER_STRENGTH_OPTIONS = ['1g', '5g', '10g', '25g', '50g', '100g']

function getStrengthOptions(dosageForm: string) {
  switch (dosageForm) {
    case 'Syrup':
    case 'Suspension':
    case 'Liquid':
    case 'Drops':
    case 'Spray':
      return LIQUID_STRENGTH_OPTIONS
    case 'Cream':
    case 'Lotion':
    case 'Gel':
    case 'Ointment':
      return TOPICAL_STRENGTH_OPTIONS
    case 'Injection':
      return INJECTION_STRENGTH_OPTIONS
    case 'Powder':
      return POWDER_STRENGTH_OPTIONS
    case 'Tablet':
    case 'Capsule':
      // Ensure tablet/capsule options only include mass units (mg/g),
      // filter out any volume units like mL or L if present.
      return GENERIC_STRENGTH_OPTIONS.filter((s) => !/mL|L\b/i.test(s))
    default:
      return Array.from(new Set([
        ...GENERIC_STRENGTH_OPTIONS,
        ...LIQUID_STRENGTH_OPTIONS,
        ...TOPICAL_STRENGTH_OPTIONS,
        ...INJECTION_STRENGTH_OPTIONS,
        ...POWDER_STRENGTH_OPTIONS,
      ]))
  }
}

function getStrengthLabel(dosageForm: string) {
  switch (dosageForm) {
    case 'Syrup':
    case 'Suspension':
    case 'Liquid':
    case 'Drops':
    case 'Spray':
      return 'Size / Volume (mL or L) *'
    case 'Cream':
    case 'Lotion':
    case 'Gel':
    case 'Ointment':
      return 'Size / Weight (g or mL) *'
    case 'Injection':
      return 'Strength / Volume (mL) *'
    case 'Powder':
      return 'Strength / Size (g) *'
    default:
      return 'Strength / Size *'
  }
}

const CLASSIFICATIONS = ['Generic', 'Branded']

function getDefaultCategory(type: string) {
  const categories = CATEGORIES_BY_TYPE[type] || CATEGORIES_BY_TYPE['Other']
  return categories[0] || ''
}

export default function MedicineForm({ medicine }: { medicine?: Medicine }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [pendingPrices, setPendingPrices] = useState<{ data: Record<string, unknown>; label: 'Product' | 'Medicine'; warnings: string[] } | null>(null)
  const [pendingDuplicate, setPendingDuplicate] = useState<{
    data: Record<string, unknown>
    label: 'Product' | 'Medicine'
    duplicate: { medicine_name: string; strength: string; dosage_form: string; quantity_in_stock: number }
  } | null>(null)
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const initialProductType = normalizeProductType(medicine?.product_type) ?? 'Medicine'
  const initialStrengthOptions = getStrengthOptions(
    initialProductType === 'Medicine' ? medicine?.dosage_form || '' : ''
  )
  const initialStrength = medicine?.strength === 'N/A' ? '' : medicine?.strength || ''
  const hasCustomStrength = Boolean(
    initialStrength && !initialStrengthOptions.includes(initialStrength)
  )
  const [productType, setProductType] = useState<ProductType>(initialProductType)
  
  // Toast notification state
  const [toast, setToast] = useState<{ type: 'error' | 'success'; message: string } | null>(null)

  const showToast = (type: 'error' | 'success', message: string) => {
    setToast({ type, message })
    if (type === 'success') {
      setTimeout(() => setToast(null), 3000)
    }
  }

  // Get available categories for current product type
  const availableCategories = CATEGORIES_BY_TYPE[productType] || CATEGORIES_BY_TYPE['Other']

  const [classification, setClassification] = useState(medicine?.classification || 'Generic')
  const [category, setCategory] = useState(
    medicine && !availableCategories.includes(medicine.category)
      ? 'OTHER'
      : medicine?.category || getDefaultCategory(productType)
  )
  const [dosageForm, setDosageForm] = useState(medicine?.dosage_form || '')
  const [strength, setStrength] = useState(
    hasCustomStrength ? 'OTHER' : initialStrength
  )

  // Generic names (support multiple)
  const [genericNames, setGenericNames] = useState<string[]>(() => {
    if (!medicine) return []
    if (Array.isArray((medicine as any).generic_names)) return (medicine as any).generic_names
    if (medicine.generic_name) return medicine.generic_name.split(',').map(s => s.trim()).filter(Boolean)
    return []
  })
  const [newGeneric, setNewGeneric] = useState('')

  const [showCategoryOther, setShowCategoryOther] = useState(
    medicine && !availableCategories.includes(medicine.category)
  )
  const [showFormOther, setShowFormOther] = useState(
    medicine && !DOSAGE_FORMS.includes(medicine.dosage_form)
  )
  const [showStrengthOther, setShowStrengthOther] = useState(hasCustomStrength)

  const [categoryOther, setCategoryOther] = useState(
    medicine && !availableCategories.includes(medicine.category) ? medicine.category : ''
  )
  const [formOther, setFormOther] = useState(
    medicine && !DOSAGE_FORMS.includes(medicine.dosage_form) ? medicine.dosage_form : ''
  )
  const [strengthOther, setStrengthOther] = useState(
    hasCustomStrength ? initialStrength : ''
  )
  const initialExpiryDate = medicine
    ? new Date(medicine.expiry_date).toISOString().split('T')[0] === NO_EXPIRY_DATE
      ? ''
      : new Date(medicine.expiry_date).toISOString().split('T')[0]
    : ''
  const [expiryDate, setExpiryDate] = useState(initialExpiryDate)
  const [noExpiry, setNoExpiry] = useState(
    Boolean(medicine && new Date(medicine.expiry_date).toISOString().split('T')[0] === NO_EXPIRY_DATE)
  )

  // Derived state
  const isMedicineProduct = productType === 'Medicine'
  const isStrengthSizeProduct = usesStrengthSizeOnly(productType)
  const hasClassificationStep = isMedicineProduct || isStrengthSizeProduct

  useEffect(() => {
    // Fetch suppliers
    async function fetchSuppliers() {
      try {
        const response = await fetch('/api/suppliers')
        const data = await response.json()
        setSuppliers(data)
      } catch (error) {
        console.error('Error fetching suppliers:', error)
      }
    }
    fetchSuppliers()
  }, [])

  useEffect(() => {
    if (medicine) return

    // Reset fields when product type changes
    const defaultCat = getDefaultCategory(productType)
    setCategory(defaultCat)
    setClassification('Generic')
    setDosageForm('')
    setStrength('')
    setCategoryOther('')
    setFormOther('')
    setStrengthOther('')
    setShowCategoryOther(false)
    setShowFormOther(false)
    setShowStrengthOther(false)
  }, [productType, medicine])

  useEffect(() => {
    if (!isMedicineProduct) return

    const selectedForm = dosageForm === 'OTHER' ? formOther.trim() : dosageForm
    if (!selectedForm) {
      setShowStrengthOther(false)
      return
    }

    const allowedStrengths = getStrengthOptions(selectedForm)
    if (strength && strength !== 'OTHER' && !allowedStrengths.includes(strength)) {
      setStrength('')
    }

    if (medicine && medicine.dosage_form === selectedForm && medicine.strength && !allowedStrengths.includes(medicine.strength)) {
      setStrengthOther(medicine.strength)
      setShowStrengthOther(true)
    }
  }, [dosageForm, formOther, isMedicineProduct, medicine, strength])

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)

    const formData = new FormData(e.currentTarget)

    // For non-medicine products, use simplified validation
    if (productType !== 'Medicine') {
      const productName = formData.get('medicine_name') as string
      const sellingPrice = formData.get('selling_price') as string
      const quantity = formData.get('quantity_in_stock') as string
      const reorderLevel = formData.get('reorder_level') as string

      if (!productName.trim()) {
        showToast('error', 'Please enter a product name')
        setLoading(false)
        return
      }
      if (!sellingPrice || isNaN(parseFloat(sellingPrice))) {
        showToast('error', 'Please enter a valid selling price')
        setLoading(false)
        return
      }
      if (!quantity || isNaN(parseInt(quantity))) {
        showToast('error', 'Please enter a valid quantity')
        setLoading(false)
        return
      }
      if (!reorderLevel || isNaN(parseInt(reorderLevel))) {
        showToast('error', 'Please enter a valid reorder level')
        setLoading(false)
        return
      }
      if (!noExpiry && !expiryDate) {
        showToast('error', 'Please select an expiry date')
        setLoading(false)
        return
      }

      const finalStrength = strength === 'OTHER' ? strengthOther.trim() : strength

      const parsedQuantity = Number(quantity)
      const parsedReorderLevel = Number(reorderLevel)

      if (!Number.isInteger(parsedQuantity) || parsedQuantity < 0 || parsedQuantity > MAX_STOCK_QUANTITY) {
        showToast('error', `Quantity must be between 0 and ${MAX_STOCK_QUANTITY.toLocaleString()}`)
        setLoading(false)
        return
      }

      if (!Number.isInteger(parsedReorderLevel) || parsedReorderLevel < 0 || parsedReorderLevel > MAX_STOCK_QUANTITY) {
        showToast('error', `Reorder level must be between 0 and ${MAX_STOCK_QUANTITY.toLocaleString()}`)
        setLoading(false)
        return
      }

      const data = {
        medicine_name: productName,
        generic_name: null,
        dosage_form: 'N/A',
        strength: isStrengthSizeProduct ? finalStrength || 'N/A' : 'N/A',
        category: 'Other',
        classification: 'N/A',
        product_type: productType,
        cost_price: parseFloat(formData.get('cost_price') as string) || 0,
        wholesaler_price: parseFloat(formData.get('wholesaler_price') as string) || 0,
        reseller_price: parseFloat(formData.get('reseller_price') as string) || 0,
        selling_price: parseFloat(sellingPrice),
        quantity_in_stock: parsedQuantity,
        expiry_date: noExpiry ? null : expiryDate,
        no_expiry: noExpiry,
        reorder_level: parsedReorderLevel,
        requires_prescription: false,
        supplier_name: formData.get('supplier_name') as string,
      }

      await saveProduct(data, 'Product')
      return
    }

    // For medicines, use detailed validation
    const finalCategory = category === 'OTHER' ? categoryOther : category
    const finalForm = dosageForm === 'OTHER' ? formOther : dosageForm
    const finalStrength = strength === 'OTHER' ? strengthOther : strength

    if (!finalCategory.trim()) {
      showToast('error', 'Please select or enter a category')
      setLoading(false)
      return
    }
    if (!finalForm.trim()) {
      showToast('error', 'Please select or enter a dosage form')
      setLoading(false)
      return
    }
    if (!finalStrength.trim()) {
      showToast('error', 'Please select a strength')
      setLoading(false)
      return
    }

    const stockInput = formData.get('quantity_in_stock') as string
    const reorderInput = formData.get('reorder_level') as string
    const parsedQuantity = Number(stockInput)
    const parsedReorderLevel = Number(reorderInput)

    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 0 || parsedQuantity > MAX_STOCK_QUANTITY) {
      showToast('error', `Quantity must be between 0 and ${MAX_STOCK_QUANTITY.toLocaleString()}`)
      setLoading(false)
      return
    }

    if (!Number.isInteger(parsedReorderLevel) || parsedReorderLevel < 0 || parsedReorderLevel > MAX_STOCK_QUANTITY) {
      showToast('error', `Reorder level must be between 0 and ${MAX_STOCK_QUANTITY.toLocaleString()}`)
      setLoading(false)
      return
    }

    if (!noExpiry && !expiryDate) {
      showToast('error', 'Please select an expiry date or mark this product as no expiry')
      setLoading(false)
      return
    }

    const data = {
      medicine_name: formData.get('medicine_name') as string,
      generic_name: formData.get('generic_name') as string,
      generic_names: genericNames,
      dosage_form: finalForm,
      strength: finalStrength,
      category: finalCategory,
      classification,
      product_type: 'Medicine',
      cost_price: parseFloat(formData.get('cost_price') as string) || 0,
      wholesaler_price: parseFloat(formData.get('wholesaler_price') as string) || 0,
      reseller_price: parseFloat(formData.get('reseller_price') as string) || 0,
      selling_price: parseFloat(formData.get('selling_price') as string),
      quantity_in_stock: parsedQuantity,
      expiry_date: noExpiry ? null : expiryDate,
      no_expiry: noExpiry,
      reorder_level: parsedReorderLevel,
      requires_prescription: formData.get('requires_prescription') === 'yes',
      supplier_name: formData.get('supplier_name') as string,
    }

    await saveProduct(data, 'Medicine')
  }

  const saveProduct = async (input: Record<string, unknown>, label: 'Product' | 'Medicine') => {
    const { prices_confirmed: pricesConfirmed, ...data } = input
    if (!pricesConfirmed) {
      const warnings = priceWarnings({
        cost: Number(data.cost_price) || 0,
        selling: Number(data.selling_price) || 0,
        wholesaler: Number(data.wholesaler_price) || 0,
        reseller: Number(data.reseller_price) || 0,
        previousSelling: medicine?.selling_price ?? 0,
      })
      if (warnings.length > 0) {
        // handleSubmit already set loading; release it so the popup waits for the user.
        setLoading(false)
        setPendingPrices({ data, label, warnings })
        return
      }
    }
    setLoading(true)
    try {
      const url = medicine ? `/api/medicines/${medicine.id}` : '/api/medicines'
      const method = medicine ? 'PUT' : 'POST'
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data),
      })

      if (res.ok) {
        showToast('success', `${label} saved successfully!`)
        setTimeout(() => {
          router.push(`/medicines?saved=${encodeURIComponent(String(data.medicine_name || label))}`)
          router.refresh()
        }, 500)
      } else {
        const errorData = await res.json().catch(() => ({}))
        if (res.status === 409 && errorData.duplicate) {
          setPendingDuplicate({ data: { ...data, prices_confirmed: true }, label, duplicate: errorData.duplicate })
        } else {
          showToast('error', errorData.error || `Failed to save ${label.toLowerCase()}`)
        }
      }
    } catch (error) {
      console.error('Error:', error)
      showToast('error', `Error saving ${label.toLowerCase()}. Please try again.`)
    } finally {
      setLoading(false)
    }
  }

  const defaultDate = medicine && !noExpiry ? new Date(medicine.expiry_date).toISOString().split('T')[0] : ''
  return (
    <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
      <section className="border border-emerald-100 bg-emerald-50/50 p-4 sm:p-5">
        <p className="text-xs font-semibold text-emerald-700">Step 1</p>
        <h2 className="mt-1 text-lg font-semibold text-slate-900">Choose the product type</h2>
        <p className="mt-1 text-sm text-slate-600">
          Choose where this product belongs. Medicine includes the complete clinical details.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {PRODUCT_TYPES.map((type) => (
            <label
              key={type}
              className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 transition ${
 productType === type
 ? 'border-emerald-300 bg-white shadow-sm'
 : 'border-slate-200 bg-white hover:bg-slate-50'
 }`}
            >
              <input
                type="radio"
                name="product_type"
                value={type}
                checked={productType === type}
                onChange={(e) => setProductType(e.target.value as ProductType)}
                className="h-4 w-4"
              />
              <span className="text-sm font-medium text-slate-700">{type}</span>
            </label>
          ))}
        </div>
      </section>

      <section className="border border-slate-200 bg-white p-4 sm:p-5">
        <p className="text-xs font-semibold text-emerald-700">Step 2</p>
        <h2 className="mt-1 text-lg font-semibold text-slate-900">Basic details</h2>
        <p className="mt-1 text-sm text-slate-600">Keep the name simple so staff can find it quickly later.</p>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Product Name *</label>
            <input
              type="text"
              name="medicine_name"
              placeholder={productType === 'Medicine' ? 'e.g. Biogesic, Tempra' : 'Enter product name'}
              defaultValue={medicine?.medicine_name}
              required
              className="input-field"
            />
          </div>

          {isMedicineProduct && (
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Generic Name *</label>
              <div className="flex flex-col gap-2">
                <div className="flex gap-2 items-center">
                  <input
                    type="text"
                    name="generic_name_input"
                    placeholder="Add generic name and press Add"
                    value={newGeneric}
                    onChange={(e) => setNewGeneric(e.target.value)}
                    className="input-field flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const v = newGeneric.trim()
                      if (!v) return
                      if (!genericNames.includes(v)) setGenericNames(prev => [...prev, v])
                      setNewGeneric('')
                    }}
                    className="btn-primary"
                  >
                    Add
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {genericNames.length === 0 && (
                    <p className="text-sm text-slate-500">No generic names added yet.</p>
                  )}
                  {genericNames.map((g, i) => (
                    <span key={i} className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-sm">
                      <span>{g}</span>
                      <button type="button" onClick={() => setGenericNames(prev => prev.filter(x => x !== g))} className="text-red-500 font-bold">×</button>
                    </span>
                  ))}
                </div>
                {/* Hidden input to include first generic for backward compatibility */}
                <input type="hidden" name="generic_name" value={genericNames[0] ?? ''} />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Supplier (Optional)</label>
            <input
              type="text"
              name="supplier_name"
              placeholder="e.g. ABC Pharma, XYZ Distributors"
              defaultValue={medicine?.supplier_id ? suppliers.find(s => s.id === medicine.supplier_id)?.supplier_name || '' : ''}
              className="input-field"
            />
            <p className="mt-1 text-xs text-slate-500">Type where you buy this from</p>
          </div>
        </div>
      </section>

      {isMedicineProduct && (
        <section className="border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-semibold text-emerald-700">Step 3</p>
          <h2 className="mt-1 text-lg font-semibold text-slate-900">Medicine classification</h2>
          <p className="mt-1 text-sm text-slate-600">How is this medicine categorized?</p>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Classification *</label>
              <select
                name="classification"
                value={classification}
                onChange={(e) => setClassification(e.target.value)}
                className="input-field"
              >
                {CLASSIFICATIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Category *</label>
              <select
                name="category"
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value)
                  setShowCategoryOther(e.target.value === 'OTHER')
                }}
                className="input-field"
              >
                <option value="">Select category</option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                <option value="OTHER">Other (specify below)</option>
              </select>
              {showCategoryOther && (
                <input
                  type="text"
                  placeholder="Enter category"
                  value={categoryOther}
                  onChange={(e) => setCategoryOther(e.target.value)}
                  className="input-field mt-2"
                />
              )}
              {showCategoryOther && similarCategory(categoryOther, availableCategories) && (
                <p className="mt-1 text-sm text-amber-800">
                  Did you mean{' '}
                  <button
                    type="button"
                    className="font-semibold underline"
                    onClick={() => {
                      setCategory(similarCategory(categoryOther, availableCategories) as string)
                      setShowCategoryOther(false)
                      setCategoryOther('')
                    }}
                  >
                    {similarCategory(categoryOther, availableCategories)}
                  </button>
                  ? Pick it to avoid a second, similar category.
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Dosage Form *</label>
              <select
                name="dosage_form"
                value={dosageForm}
                onChange={(e) => {
                  setDosageForm(e.target.value)
                  setShowFormOther(e.target.value === 'OTHER')
                }}
                className="input-field"
              >
                <option value="">Select form</option>
                {DOSAGE_FORMS.map((form) => (
                  <option key={form} value={form}>
                    {form}
                  </option>
                ))}
                <option value="OTHER">Other (specify below)</option>
              </select>
              {showFormOther && (
                <input
                  type="text"
                  placeholder="e.g. Lotion, Spray"
                  value={formOther}
                  onChange={(e) => setFormOther(e.target.value)}
                  className="input-field mt-2"
                />
              )}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                {getStrengthLabel(dosageForm === 'OTHER' ? formOther.trim() : dosageForm)}
              </label>
              <select
                name="strength"
                value={strength}
                onChange={(e) => {
                  setStrength(e.target.value)
                  setShowStrengthOther(e.target.value === 'OTHER')
                }}
                className="input-field"
              >
                <option value="">Select strength</option>
                {getStrengthOptions(dosageForm === 'OTHER' ? formOther.trim() : dosageForm).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
                <option value="OTHER">Other (specify below)</option>
              </select>
              {showStrengthOther && (
                <input
                  type="text"
                  placeholder={
                    dosageForm === 'Syrup' || dosageForm === 'Suspension' || dosageForm === 'Liquid'
                      ? 'e.g. 150mL, 1L'
                      : 'e.g. 750mg, 15mL, 2%'
                  }
                  value={strengthOther}
                  onChange={(e) => setStrengthOther(e.target.value)}
                  className="input-field mt-2"
                />
              )}
            </div>
          </div>
        </section>
      )}

      {isStrengthSizeProduct && (
        <section className="border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-semibold text-emerald-700">Step 3</p>
          <h2 className="mt-1 text-lg font-semibold text-slate-900">{isMedicineProduct ? 'Medicine classification' : 'Size / package'}</h2>
          <p className="mt-1 text-sm text-slate-600">Select a strength or package size if applicable. Leave it blank to save N/A.</p>

          <div className="mt-4 max-w-xl">
            <label className="mb-1 block text-sm font-medium text-slate-700">Strength / Size (Optional)</label>
            <select
              name="strength"
              value={strength}
              onChange={(e) => {
                setStrength(e.target.value)
                setShowStrengthOther(e.target.value === 'OTHER')
              }}
              className="input-field"
            >
              <option value="">N/A / Not applicable</option>
              {getStrengthOptions('').map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
              <option value="OTHER">Other (specify below)</option>
            </select>
            {showStrengthOther && (
              <input
                type="text"
                placeholder="e.g. 75mL, 150g, 2%, small, box of 10"
                value={strengthOther}
                onChange={(e) => setStrengthOther(e.target.value)}
                className="input-field mt-2"
              />
            )}
          </div>
        </section>
      )}

      <section className="border border-slate-200 bg-white p-4 sm:p-5">
        <p className="text-xs font-semibold text-emerald-700">Step {hasClassificationStep ? '4' : '3'}</p>
        <h2 className="mt-1 text-lg font-semibold text-slate-900">Pricing and stock</h2>
        <p className="mt-1 text-sm text-slate-600">These are the fields staff usually enter every time.</p>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Cost Price (₱)</label>
            <input
              type="number"
              name="cost_price"
              step="0.01"
              min="0"
              placeholder="Cost from supplier"
              defaultValue={medicine?.cost_price}
              onFocus={(e) => e.target.select()}
              className="input-field"
            />
            <p className="mt-1 text-xs text-slate-500">Optional - for profit reports</p>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Wholesaler Price (₱)</label>
            <input
              type="number"
              name="wholesaler_price"
              step="0.01"
              min="0"
              placeholder="Price for wholesaler"
              defaultValue={(medicine as any)?.wholesaler_price}
              onFocus={(e) => e.target.select()}
              className="input-field"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Reseller Price (₱)</label>
            <input
              type="number"
              name="reseller_price"
              step="0.01"
              min="0"
              placeholder="Price for reseller"
              defaultValue={(medicine as any)?.reseller_price}
              onFocus={(e) => e.target.select()}
              className="input-field"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Selling Price (₱) *</label>
            <input
              type="number"
              name="selling_price"
              step="0.01"
              min="0"
              placeholder="Price to customer"
              defaultValue={medicine?.selling_price}
              onFocus={(e) => e.target.select()}
              required
              className="input-field"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Quantity in Stock *</label>
            <input
              type="number"
              name="quantity_in_stock"
              min="0"
              max={MAX_STOCK_QUANTITY}
              placeholder="Current stock"
              defaultValue={medicine?.quantity_in_stock}
              required
              readOnly={Boolean(medicine)}
              aria-describedby={medicine ? 'quantity-in-stock-help' : undefined}
              className={`input-field ${medicine ? 'cursor-not-allowed bg-slate-100 text-slate-600' : ''}`}
            />
            {medicine && (
              <p id="quantity-in-stock-help" className="mt-1 text-xs text-slate-600">
                To change stock, use Add Batch or Stock Adjustment.
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Reorder Level *</label>
            <input
              type="number"
              name="reorder_level"
              min="0"
              max={MAX_STOCK_QUANTITY}
              placeholder="Alert when stock drops below"
              defaultValue={medicine?.reorder_level}
              required
              className="input-field"
            />
            <p className="mt-1 text-xs text-slate-500">You'll be alerted to reorder</p>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1 block text-sm font-medium text-slate-700">Expiry Date {noExpiry ? '' : '*'}</label>
            <input
              type="date"
              value={noExpiry ? '' : expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              required={!noExpiry}
              disabled={noExpiry}
              autoComplete="off"
              className="input-field"
            />
            {noExpiry && (
              <p className="mt-1 text-xs text-slate-500">This will be stored as a no-expiry item.</p>
            )}
            <label className="mt-3 flex items-center gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={noExpiry}
                onChange={(e) => {
                  const checked = e.target.checked
                  setNoExpiry(checked)
                  if (checked) {
                    setExpiryDate('')
                  } else if (!expiryDate && initialExpiryDate) {
                    setExpiryDate(initialExpiryDate)
                  }
                }}
                className="h-4 w-4"
              />
              No expiry
            </label>
          </div>
        </div>
      </section>

      {isMedicineProduct && (
        <section className="border border-slate-200 bg-white p-4 sm:p-5">
          <p className="text-xs font-semibold text-emerald-700">Step 5</p>
          <h2 className="mt-1 text-lg font-semibold text-slate-900">Prescription requirement</h2>
          <p className="mt-1 text-sm text-slate-600">Does this medicine require a prescription?</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 hover:bg-slate-50">
              <input
                type="radio"
                name="requires_prescription"
                value="no"
                defaultChecked={!medicine?.requires_prescription}
                className="h-4 w-4"
              />
              <span className="text-sm text-slate-700">No Prescription Needed</span>
            </label>
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 hover:bg-slate-50">
              <input
                type="radio"
                name="requires_prescription"
                value="yes"
                defaultChecked={medicine?.requires_prescription}
                className="h-4 w-4"
              />
              <span className="text-sm text-slate-700">Requires Prescription</span>
            </label>
          </div>
        </section>
      )}

      <div className="flex flex-col gap-2 border-t border-slate-200 pt-4 sm:flex-row">
        <button
          type="submit"
          disabled={loading}
          className="btn-primary w-full justify-center disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {loading ? 'Saving...' : medicine ? 'Update Product' : 'Add Product'}
        </button>
        <button type="button" onClick={() => router.back()} className="btn-secondary w-full justify-center sm:w-auto">
          Cancel
        </button>
      </div>

      {toast && (
        <div
          className={`fixed top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 rounded-lg px-6 py-4 flex items-center gap-3 max-w-sm animate-in fade-in z-50 ${
 toast.type === 'error'
 ? 'bg-red-50 border border-red-200'
 : 'bg-emerald-50 border border-emerald-200'
 }`}
        >
          <div
            className={`h-6 w-6 rounded-full flex items-center justify-center text-white text-sm font-bold flex-shrink-0 ${
 toast.type === 'error' ? 'bg-red-500' : 'bg-emerald-500'
 }`}
          >
            {toast.type === 'error' ? '!' : '✓'}
          </div>
          <p className={`text-sm font-medium ${toast.type === 'error' ? 'text-red-700' : 'text-emerald-700'}`}>
            {toast.message}
          </p>
          {toast.type === 'error' && (
            <button
              onClick={() => setToast(null)}
              className="ml-auto text-red-400 hover:text-red-600 font-bold flex-shrink-0"
            >
              ×
            </button>
          )}
        </div>
      )}

      <ConfirmModal
        open={pendingPrices !== null}
        title="Check the prices"
        message={pendingPrices ? `${pendingPrices.warnings.join(' ')} Save anyway?` : ''}
        confirmLabel="Save anyway"
        loading={loading}
        onConfirm={() => {
          const pending = pendingPrices
          setPendingPrices(null)
          if (pending) void saveProduct({ ...pending.data, prices_confirmed: true }, pending.label)
        }}
        onClose={() => setPendingPrices(null)}
      />

      <ConfirmModal
        open={pendingDuplicate !== null}
        title="This product already exists"
        message={pendingDuplicate
          ? `${pendingDuplicate.duplicate.medicine_name} ${pendingDuplicate.duplicate.strength} (${pendingDuplicate.duplicate.dosage_form}) is already in the list with ${pendingDuplicate.duplicate.quantity_in_stock} in stock. ${medicine ? 'Save this product with the same details anyway?' : 'To add more stock, use Add Batch instead. Add it as a separate product anyway?'}`
          : ''}
        confirmLabel={medicine ? 'Save anyway' : 'Add anyway'}
        loading={loading}
        onConfirm={() => {
          const pending = pendingDuplicate
          setPendingDuplicate(null)
          if (pending) void saveProduct({ ...pending.data, confirm_duplicate: true }, pending.label)
        }}
        onClose={() => setPendingDuplicate(null)}
      />
    </form>
  )
}

import { editDistance } from './fuzzy-search'

/** Medicine categories staff pick from (merged from the store's own list on 2026-12-13). */
export const MEDICINE_CATEGORIES = [
  'Pain & Fever',
  'Acid & Ulcer',
  'Allergy',
  'Anthelmintic',
  'Anti-Acne',
  'Anti-Angina',
  'Anti-inflammatory',
  'Antibiotic',
  'Antidepressant',
  'Antiepileptic',
  'Antifungal',
  'Antimalarial',
  'Antituberculosis',
  'Asthma',
  'Blood Thinner',
  'Cancer',
  'Cholesterol',
  'Cough & Cold',
  'Dementia',
  'Diabetes',
  'Diarrhea',
  'Diuretic',
  'Electrolyte',
  'Fatty Liver',
  'Gout',
  'Headache & Migraine',
  'Hypertension',
  'Immunosuppressant',
  'Mucolytic',
  'Nasal Decongestant',
  'Probiotic',
  'Prostate',
  'Sore Throat & Mouth',
  'Thyroid',
  'Varicose Vein',
  'Vertigo',
  'Vitamins & Supplements',
  "Women's Health & Hormones",
]

const letters = (value: string) => value.toLowerCase().replace(/[^a-z]/g, '')

/**
 * The listed category a typed one probably means, so "coughing", "Antihypertensive" or "diabetis"
 * don't become new categories next to "Cough & Cold", "Hypertension" and "Diabetes". Null if none is close.
 */
export function similarCategory(typed: string, categories: string[] = MEDICINE_CATEGORIES) {
  const input = letters(typed)
  if (input.length < 3) return null
  for (const category of categories) {
    if (letters(category) === input) return category
  }
  for (const category of categories) {
    // "anti" is in too many names to mean anything on its own.
    const words = category.toLowerCase().split(/[^a-z]+/).filter((word) => word.length >= 4 && word !== 'anti')
    // A shared word stem: "coughing" has "cough", "antihypertensive" has "hyper(tension)".
    if (words.some((word) => input.includes(word.slice(0, 5)))) return category
    if (editDistance(input, letters(category)) <= 2) return category
  }
  return null
}

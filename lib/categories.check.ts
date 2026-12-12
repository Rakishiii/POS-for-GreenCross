// Run: npx ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node"}' lib/categories.check.ts
import assert from 'node:assert'
import { similarCategory } from './categories'
const cases: [string, string | null][] = [
  ['coughing', 'Cough & Cold'], ['COUGH', 'Cough & Cold'], ['Antihypertensive', 'Hypertension'], ['diabetis', 'Diabetes'],
  ['Vitamin C', 'Vitamins & Supplements'], ['antiacne', 'Anti-Acne'], ['pain killer', 'Pain & Fever'], ['Antibiotics', 'Antibiotic'],
  ['Heart attack', null], ['Ophthalmic', null], ['ab', null],
]
for (const [typed, expected] of cases) assert.strictEqual(similarCategory(typed), expected, typed)
console.log('similarCategory: all', cases.length, 'cases pass')

// Self-check for lib/price-warnings.ts and lib/product-label.ts. Run: npx ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node"}' lib/price-warnings.check.ts
import assert from 'node:assert/strict'
import { isPastDate, priceWarnings } from './price-warnings'
import { productLabel, variantLabel } from './product-label'

assert.equal(priceWarnings({ cost: 15, selling: 20, previousSelling: 20 }).length, 0)
assert.equal(priceWarnings({ cost: 15, selling: 2020, previousSelling: 20 }).length, 1) // "20" typed after "20"
assert.equal(priceWarnings({ cost: 30, selling: 20 }).length, 1) // cost above SRP
assert.equal(priceWarnings({ cost: 1, selling: 5, wholesaler: 10, reseller: 6 }).length, 2)
assert.equal(priceWarnings({ cost: 0, selling: 0, previousSelling: 0 }).length, 0)

assert.ok(isPastDate('2025-01-01'))
assert.ok(!isPastDate('2999-01-01'))
assert.ok(!isPastDate('not a date'))

assert.equal(variantLabel({ strength: '10mg', dosage_form: 'Tablet' }), '10mg Tablet')
assert.equal(variantLabel({ strength: 'N/A', dosage_form: 'Syrup' }), 'Syrup')
assert.equal(productLabel({ medicine_name: 'QA Biogesic', strength: null, dosage_form: '' }), 'QA Biogesic')

console.log('price-warnings: all checks passed')

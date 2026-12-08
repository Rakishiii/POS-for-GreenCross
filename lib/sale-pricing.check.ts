// Self-check for lib/sale-pricing.ts. Run: npx ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node"}' lib/sale-pricing.check.ts
import assert from 'node:assert/strict'
import { allowedUnitPrices, isAllowedLinePrice } from './sale-pricing'

const medicine = { selling_price: 100, reseller_price: 90, wholesaler_price: 80 }
const batch = { selling_price: 110, reseller_price: 0, wholesaler_price: 85 }

// Cashier: batch SRP only.
const cashier = allowedUnitPrices({ medicine, batch, promotions: [], role: 'Cashier' })
assert.deepEqual(cashier, [110])
assert.ok(isAllowedLinePrice(110, 0, cashier))
assert.ok(isAllowedLinePrice(88, 20, cashier)) // 20% off SRP
assert.ok(!isAllowedLinePrice(85, 0, cashier)) // wholesale price is not for cashiers
assert.ok(!isAllowedLinePrice(0.01, 0, cashier))
assert.ok(!isAllowedLinePrice(55, 50, cashier)) // only the 20% item discount exists

// Manager: batch reseller is 0, so reseller falls back to the product's 90; wholesale uses the batch's 85.
const manager = allowedUnitPrices({ medicine, batch, promotions: [], role: 'Manager' })
assert.deepEqual(manager, [110, 90, 85])

// No batch: product prices.
assert.deepEqual(allowedUnitPrices({ medicine, batch: null, promotions: [], role: 'Cashier' }), [100])

// Promo batch: 10% off and P5 off SRP.
const promo = allowedUnitPrices({ medicine, batch, promotions: [{ type: 'percent', value: 10 }, { type: 'fixed', value: 5 }], role: 'Cashier' })
assert.ok(isAllowedLinePrice(99, 0, promo))
assert.ok(isAllowedLinePrice(105, 0, promo))

console.log('sale-pricing: all checks passed')

// Self-check for lib/discounts.ts. Run: npx ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node"}' lib/discounts.check.ts
import assert from 'node:assert/strict'
import { saleDiscountError } from './discounts'

// Promo ₱4.50 + Syrup ₱5: 100% off the syrup leaves ₱4.50 but gives the syrup away free.
assert.ok(saleDiscountError(9.5, 5, 5, 4.5, 'Admin'))
assert.equal(saleDiscountError(9.5, 5, 4.95, 4.55, 'Admin'), null) // 99% is fine
assert.equal(saleDiscountError(10, 10, 2, 8, 'Cashier'), null) // cashier 20%
assert.ok(saleDiscountError(10, 10, 2.5, 7.5, 'Cashier')) // cashier 25%
console.log('discounts: all checks passed')

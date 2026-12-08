// Self-check for lib/fuzzy-search.ts. Run: npx ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node"}' lib/fuzzy-search.check.ts
import assert from 'node:assert/strict'
import { editDistance, fuzzyScore } from './fuzzy-search'

const words = (text: string) => text.toLowerCase().split(/\s+/)

assert.equal(editDistance('biogesik', 'biogesic'), 1)
assert.equal(editDistance('baiogesic', 'biogesic'), 1)
assert.equal(editDistance('biogseic', 'biogesic'), 1) // swapped letters count once

assert.equal(fuzzyScore('biogesik', words('Biogesic Paracetamol')), 1)
assert.equal(fuzzyScore('paracetamool', words('Biogesic Paracetamol')), 1)
assert.equal(fuzzyScore('amoxicilin', words('Amoxil Amoxicillin')), 1)
assert.equal(fuzzyScore('biogesik para', words('Biogesic Paracetamol')), 1) // half-typed second word
assert.equal(fuzzyScore('neozep', words('Biogesic Paracetamol')), null)
assert.equal(fuzzyScore('bio', words('Diogesic')), null) // under 4 letters: no typos allowed
assert.equal(fuzzyScore('biogxxik', words('Biogesic')), null) // 3 typos is too many

console.log('fuzzy-search: all checks passed')

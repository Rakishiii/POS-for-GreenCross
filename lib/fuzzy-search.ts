/**
 * Typo-tolerant matching for the POS search, used only when the normal search finds nothing.
 * "biogesik" finds "biogesic"; "amoxicilin" finds "amoxicillin".
 */

/** Typos allowed for a query word of this length: none under 4 letters, 1 up to 6, 2 from 7. */
function allowedTypos(length: number) {
  if (length < 4) return 0
  return length <= 6 ? 1 : 2
}

/** Edit distance counting a swap of two neighbouring letters as one typo. */
export function editDistance(a: string, b: string) {
  const rows = a.length + 1
  const cols = b.length + 1
  const d: number[][] = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)))
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[rows - 1][cols - 1]
}

/** Fewest typos between a query word and the start of a product word (so half-typed words still match). */
function wordDistance(queryWord: string, word: string) {
  if (word.includes(queryWord)) return 0
  let best = Infinity
  for (let length = queryWord.length - 1; length <= queryWord.length + 1; length++) {
    if (length < 1 || length > word.length) continue
    best = Math.min(best, editDistance(queryWord, word.slice(0, length)))
  }
  return best
}

/**
 * Total typos for the product, or null when it doesn't match.
 * Every query word must match some product word within its allowed typos.
 */
export function fuzzyScore(query: string, productWords: string[]) {
  let total = 0
  for (const queryWord of query.split(/\s+/).filter(Boolean)) {
    const allowed = allowedTypos(queryWord.length)
    let best = Infinity
    for (const word of productWords) best = Math.min(best, wordDistance(queryWord, word))
    if (best > allowed) return null
    total += best
  }
  return total
}

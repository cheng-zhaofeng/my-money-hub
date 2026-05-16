/**
 * Normalize a name/alias for matching.
 *
 * Pipeline:
 *   1. NFKC normalization — folds full-width to half-width (ＡＡＰＬ → AAPL, １ → 1)
 *   2. Lowercase — ASCII only (Chinese unaffected)
 *   3. Strip all whitespace + Unicode punctuation (`\p{P}`)
 *
 * Pure, deterministic, SSR-safe. No Date.now / Math.random / window access.
 */
export function normalizeName(raw: string): string {
  return raw
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\p{P}]+/gu, "");
}

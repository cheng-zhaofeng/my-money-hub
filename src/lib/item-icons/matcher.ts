import type { Category } from "@/lib/finance-store";
import type { IconEntry } from "./types";
import { normalizeName } from "./normalize";
import { GENERIC_ICONS } from "./catalog/generic";
import { BANK_ICONS } from "./catalog/banks";
import { PAYMENT_ICONS } from "./catalog/payments";
import { CRYPTO_ICONS } from "./catalog/crypto";
import { STOCK_ICONS } from "./catalog/stocks";

// Import catalogs directly (rather than the re-exported ITEM_ICONS) to keep
// matcher.ts independent of index.ts and avoid ES-module circular-import
// semantics under SSR.
const ALL_ICONS: readonly IconEntry[] = [
  ...GENERIC_ICONS,
  ...BANK_ICONS,
  ...PAYMENT_ICONS,
  ...CRYPTO_ICONS,
  ...STOCK_ICONS,
];

const GENERIC_FOR: Record<Category, string> = {
  cash: "generic-cash",
  investment: "generic-investment",
  frozen: "generic-frozen",
  liability: "generic-liability",
};

// Built once at module eval. Deterministic. No window / Date.now / Math.random.
const EXACT_MAP: Map<string, IconEntry> = new Map();
const ALIASES_SORTED: Array<{ norm: string; entry: IconEntry }> = [];

for (const entry of ALL_ICONS) {
  const names = [entry.displayName, ...entry.aliases];
  for (const raw of names) {
    const norm = normalizeName(raw);
    if (norm.length === 0) continue;
    if (!EXACT_MAP.has(norm)) EXACT_MAP.set(norm, entry);
    ALIASES_SORTED.push({ norm, entry });
  }
}
// Longest-alias-first so longer matches win substring resolution.
ALIASES_SORTED.sort((a, b) => b.norm.length - a.norm.length);

/**
 * Resolve an item name to an Icon_ID. Pure + deterministic.
 *
 * Algorithm:
 *   1. Normalize input (NFKC → lowercase → strip spaces/punct).
 *   2. Empty → category generic id.
 *   3. Exact normalized hit against displayName or any alias.
 *   4. Longest-first substring sweep (bidirectional inclusion).
 *   5. Fallback to category generic id.
 *
 * Guarantees:
 *   - Output is always a valid Icon_ID present in the catalog.
 *   - Same (name, category) always returns the same id within a process.
 *   - No side effects.
 */
export function matchIcon(name: string, category: Category): string {
  const norm = normalizeName(name);
  if (norm.length === 0) return GENERIC_FOR[category];

  const exact = EXACT_MAP.get(norm);
  if (exact) return exact.id;

  for (const a of ALIASES_SORTED) {
    if (norm.includes(a.norm) || a.norm.includes(norm)) {
      return a.entry.id;
    }
  }

  return GENERIC_FOR[category];
}

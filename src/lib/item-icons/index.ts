import { GENERIC_ICONS } from "./catalog/generic";
import { BANK_ICONS } from "./catalog/banks";
import { PAYMENT_ICONS } from "./catalog/payments";
import { CRYPTO_ICONS } from "./catalog/crypto";
import { STOCK_ICONS } from "./catalog/stocks";
import type { IconEntry, IconGroup } from "./types";

export const ITEM_ICONS: readonly IconEntry[] = [
  ...GENERIC_ICONS,
  ...BANK_ICONS,
  ...PAYMENT_ICONS,
  ...CRYPTO_ICONS,
  ...STOCK_ICONS,
];

export const ICON_GROUPS: readonly IconGroup[] = [
  { id: "generic", label: "通用", entries: GENERIC_ICONS },
  { id: "bank", label: "银行", entries: BANK_ICONS },
  { id: "payment", label: "支付", entries: PAYMENT_ICONS },
  { id: "crypto", label: "加密货币", entries: CRYPTO_ICONS },
  { id: "stock", label: "美股", entries: STOCK_ICONS },
];

const BY_ID = new Map<string, IconEntry>(ITEM_ICONS.map((e) => [e.id, e]));

// Development-time catalog health check.
// Throws loudly in dev if two entries share an id; stripped from prod bundle.
if (process.env.NODE_ENV !== "production") {
  const seen = new Set<string>();
  for (const e of ITEM_ICONS) {
    if (seen.has(e.id)) {
      throw new Error(`[item-icons] duplicate id: ${e.id}`);
    }
    seen.add(e.id);
  }
}

export function getIconById(id: string): IconEntry | undefined {
  return BY_ID.get(id);
}

export { matchIcon } from "./matcher";
export type { IconEntry, IconGroup, IconCategory } from "./types";

import { getIconById, matchIcon, type IconCategory, type IconEntry } from "@/lib/item-icons";
import { isCustomIconId } from "@/lib/item-icons/custom-icons";
import type { Category, Item, ExchangeRates } from "@/lib/finance-store";
import { calcItemTotal } from "@/lib/finance-store";

// Human-readable labels for each IconCategory. Shown when we auto-infer a
// group from the item's resolved icon (e.g. Apple icon → "美股").
const CATEGORY_LABEL: Record<IconCategory, string> = {
  bank: "银行",
  payment: "支付",
  crypto: "加密货币",
  stock: "美股",
  generic: "其他",
};

// Generic icons that carry a more specific asset-type meaning than plain "其他".
const GENERIC_ID_TO_GROUP: Record<string, string> = {
  "generic-stock": "美股",
  "generic-crypto": "加密货币",
  "generic-bank": "银行",
  "generic-fund": "基金",
  "generic-realestate": "房产",
  "generic-gold": "黄金",
  "generic-cash": "现金",
  "generic-investment": "其他",
  "generic-frozen": "其他",
  "generic-liability": "其他",
};

/**
 * Infer a group label from the item's resolved icon when the user hasn't
 * picked one manually. Uses the matcher + brand taxonomy, so "招商银行" lands
 * in "银行", "Bitcoin" in "加密货币", "AAPL" in "美股", etc.
 */
export function inferGroup(item: Item): string {
  const iconId =
    item.icon && !isCustomIconId(item.icon) ? item.icon : matchIcon(item.name, item.category);
  const entry: IconEntry | undefined = getIconById(iconId);
  if (!entry) return "其他";
  if (entry.category === "generic") {
    return GENERIC_ID_TO_GROUP[entry.id] ?? CATEGORY_LABEL.generic;
  }
  return CATEGORY_LABEL[entry.category];
}

/** Resolve the group to display: user override > auto inference. */
export function resolveGroup(item: Item): string {
  return item.group && item.group.trim().length > 0 ? item.group.trim() : inferGroup(item);
}

export interface GroupSlice {
  group: string;
  totalCNY: number;
  items: Item[];
}

/**
 * Roll up the ROOT items of a category into group slices.
 * Sub-items inherit their root's group (via calcItemTotal summing the subtree).
 * Returned slices are sorted by totalCNY desc.
 */
export function rollupGroups(items: Item[], rates: ExchangeRates): GroupSlice[] {
  const byGroup = new Map<string, GroupSlice>();
  for (const item of items) {
    const group = resolveGroup(item);
    const cny = calcItemTotal(item, rates);
    const slice = byGroup.get(group);
    if (slice) {
      slice.totalCNY += cny;
      slice.items.push(item);
    } else {
      byGroup.set(group, { group, totalCNY: cny, items: [item] });
    }
  }
  return [...byGroup.values()].sort((a, b) => b.totalCNY - a.totalCNY);
}

export interface GroupLeaf {
  /** Display key — normalized item name or icon id when it's a known brand. */
  key: string;
  /** Human label shown in legend. */
  label: string;
  /** Resolved icon id for rendering alongside the pie legend. */
  iconId: string;
  totalCNY: number;
  /** Underlying items that merged into this leaf (may span categories). */
  items: Item[];
}

/**
 * Roll up leaf-level slices **within** a group, merging by asset identity.
 *
 * Merge rule:
 *   - If item.icon points to a known brand icon → merge under that icon.
 *   - Else → merge by normalized name (lowercase + trimmed).
 *
 * This collapses "Bitcoin (交易所A)" + "Bitcoin (交易所B)" into a single slice,
 * whether they live at the root or as nested children.
 */
export function rollupGroupLeaves(items: Item[], rates: ExchangeRates): GroupLeaf[] {
  const flat: Item[] = [];
  const walk = (list: Item[]) => {
    for (const i of list) {
      flat.push(i);
      if (i.children && i.children.length > 0) walk(i.children);
    }
  };
  walk(items);

  const leaves = new Map<string, GroupLeaf>();
  for (const item of flat) {
    const ownCNY = selfCNY(item, rates);
    if (ownCNY === 0) continue; // skip pure parents whose value is solely children

    const { key, label, iconId } = identifyLeaf(item);
    const existing = leaves.get(key);
    if (existing) {
      existing.totalCNY += ownCNY;
      existing.items.push(item);
    } else {
      leaves.set(key, {
        key,
        label,
        iconId,
        totalCNY: ownCNY,
        items: [item],
      });
    }
  }
  return [...leaves.values()].sort((a, b) => b.totalCNY - a.totalCNY);
}

// Stable key + display metadata for an item when merging leaves.
function identifyLeaf(item: Item): { key: string; label: string; iconId: string } {
  const iconId =
    item.icon && !isCustomIconId(item.icon) ? item.icon : matchIcon(item.name, item.category);
  const entry: IconEntry | undefined = getIconById(iconId);

  // Known brand → merge by icon id; display with the brand's canonical name.
  if (entry && entry.category !== "generic") {
    return {
      key: `icon:${entry.id}`,
      label: entry.displayName,
      iconId: entry.id,
    };
  }

  // Otherwise merge by normalized name so users with the same custom name
  // across categories still aggregate (e.g. "黄金 ETF" in 现金 vs 投资).
  const normalizedName = item.name.trim().toLowerCase().replace(/\s+/g, " ");
  return {
    key: `name:${normalizedName}`,
    label: item.name.trim() || "未命名",
    iconId,
  };
}

// Self-only CNY for a single item (excludes children — avoids double-count
// when the whole tree is traversed flat).
function selfCNY(item: Item, rates: ExchangeRates): number {
  const { amount, currency } = item;
  if (!amount) return 0;
  if (currency === "USD") return amount * rates.USD_CNY;
  if (currency === "HKD") return amount * rates.HKD_CNY;
  return amount;
}

/**
 * Collect distinct group labels currently in use across all items.
 * Used to power the datalist in EditRow so the user can pick existing groups.
 */
export function collectExistingGroups(items: Item[]): string[] {
  const set = new Set<string>();
  for (const item of items) {
    const g = resolveGroup(item);
    if (g) set.add(g);
  }
  return [...set].sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
}

/**
 * Default suggestions by category so an empty-state 投资 card shows a datalist
 * populated with "美股 / 加密货币 / 基金 / 房产 / 黄金 / 其他" etc.
 */
export const CATEGORY_GROUP_SUGGESTIONS: Record<Category, string[]> = {
  investment: ["美股", "A股", "港股", "加密货币", "基金", "债券", "黄金", "房产", "其他"],
  cash: ["银行", "支付", "储蓄", "外币", "其他"],
  frozen: ["公积金", "社保", "押金", "借出", "其他"],
  liability: ["信用卡", "房贷", "车贷", "消费贷", "借款", "其他"],
};

/** Sum the total CNY across all top-level items. */
export function sumRootItems(items: Item[], rates: ExchangeRates): number {
  return items.reduce((s, i) => s + calcItemTotal(i, rates), 0);
}

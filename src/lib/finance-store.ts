import { useEffect, useState, useCallback, useMemo } from "react";

export type Category = "investment" | "cash" | "frozen" | "liability";
export type Currency = "CNY" | "USD" | "HKD";

export interface Item {
  id: string;
  category: Category;
  name: string;
  amount: number;
  currency: Currency;
  note?: string;
  updatedAt: number;
  parentId?: string; // if set, this is a sub-item
  children?: Item[]; // populated at runtime for tree view
  icon?: string; // optional Icon_ID; undefined = auto-match by name + category
  group?: string; // optional sub-grouping within a category (e.g. "美股", "加密货币")
}

// Coerce an arbitrary persisted/imported `icon` field into a valid Icon_ID or undefined.
// Non-strings, empty strings, and all-whitespace strings collapse to undefined;
// otherwise the value is returned trimmed. Never throws.
function normalizeIcon(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

// Coerce an arbitrary persisted/imported `group` field into a valid label or undefined.
// Same rules as icon. Free-form strings capped at 32 chars to avoid localStorage bloat.
function normalizeGroup(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim().slice(0, 32);
  return trimmed.length === 0 ? undefined : trimmed;
}

export interface ExchangeRates {
  USD_CNY: number;
  HKD_CNY: number;
}

const KEY = "finance-dashboard-items-v2";
const RATES_KEY = "finance-dashboard-rates-v1";
const SNAP_KEY = "finance-dashboard-snapshots-v1";

const DEFAULT_RATES: ExchangeRates = { USD_CNY: 7.2, HKD_CNY: 0.92 };

// --- Exchange rates ---

function loadRates(): ExchangeRates {
  if (typeof window === "undefined") return DEFAULT_RATES;
  try {
    const raw = localStorage.getItem(RATES_KEY);
    if (!raw) return DEFAULT_RATES;
    return { ...DEFAULT_RATES, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_RATES;
  }
}

function saveRates(rates: ExchangeRates) {
  if (typeof window === "undefined") return;
  localStorage.setItem(RATES_KEY, JSON.stringify(rates));
}

// Fetch live rates from free API (fawazahmed0/exchange-api, no key needed)
// Returns null if fetch fails — caller should fall back to stored rates
export async function fetchLiveRates(): Promise<ExchangeRates | null> {
  try {
    const [usdRes, hkdRes] = await Promise.all([
      fetch("https://latest.currency-api.pages.dev/v1/currencies/usd.json"),
      fetch("https://latest.currency-api.pages.dev/v1/currencies/hkd.json"),
    ]);
    if (!usdRes.ok || !hkdRes.ok) return null;
    const usdData = await usdRes.json();
    const hkdData = await hkdRes.json();
    const usdCny = usdData?.usd?.cny;
    const hkdCny = hkdData?.hkd?.cny;
    if (typeof usdCny !== "number" || typeof hkdCny !== "number") return null;
    return {
      USD_CNY: Math.round(usdCny * 10000) / 10000,
      HKD_CNY: Math.round(hkdCny * 10000) / 10000,
    };
  } catch {
    return null;
  }
}

export function toCNY(amount: number, currency: Currency, rates: ExchangeRates): number {
  if (currency === "CNY") return amount;
  if (currency === "USD") return amount * rates.USD_CNY;
  if (currency === "HKD") return amount * rates.HKD_CNY;
  return amount;
}

// --- Items ---

function load(): Item[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      // Try migrating from v1
      const v1 = localStorage.getItem("finance-dashboard-items-v1");
      if (v1) {
        const old = JSON.parse(v1) as Array<Record<string, unknown>>;
        const migrated: Item[] = old.map((i) => ({
          id: (i.id as string) || crypto.randomUUID(),
          category: i.category as Category,
          name: String(i.name ?? ""),
          amount: Number(i.amount) || 0,
          currency: "CNY" as Currency,
          note: i.note as string | undefined,
          updatedAt: (i.updatedAt as number) || Date.now(),
          parentId: undefined,
          icon: undefined,
        }));
        save(migrated);
        return migrated;
      }
      return seed();
    }
    // Parse and normalize icon field in-memory only — do NOT write back to
    // localStorage here (R1.4). The on-disk JSON is left untouched until the
    // user triggers an explicit CRUD action.
    const parsed = JSON.parse(raw) as Array<Record<string, unknown>>;
    return parsed.map((i) => ({
      ...(i as unknown as Item),
      icon: normalizeIcon(i.icon),
      group: normalizeGroup(i.group),
    }));
  } catch {
    return [];
  }
}

function seed(): Item[] {
  const now = Date.now();
  const s: Item[] = [
    {
      id: crypto.randomUUID(),
      category: "cash",
      name: "微信",
      amount: 0,
      currency: "CNY",
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      category: "cash",
      name: "支付宝",
      amount: 0,
      currency: "CNY",
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      category: "cash",
      name: "中国银行",
      amount: 0,
      currency: "CNY",
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      category: "investment",
      name: "美股券商",
      amount: 0,
      currency: "USD",
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      category: "investment",
      name: "加密货币",
      amount: 0,
      currency: "USD",
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      category: "frozen",
      name: "公积金",
      amount: 0,
      currency: "CNY",
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      category: "frozen",
      name: "房屋押金",
      amount: 0,
      currency: "CNY",
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      category: "liability",
      name: "信用卡",
      amount: 0,
      currency: "CNY",
      updatedAt: now,
    },
  ];
  if (typeof window !== "undefined") localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}

function save(items: Item[]) {
  if (typeof window === "undefined") return;
  // Strip runtime `children` before saving. Also drop `icon: undefined` / `group: undefined`
  // keys so the on-disk JSON never contains `"icon": null` / `"group": null`.
  const clean = items.map(({ children, ...rest }) => {
    const out: Record<string, unknown> = { ...rest };
    if (out.icon === undefined) delete out.icon;
    if (out.group === undefined) delete out.group;
    return out;
  });
  localStorage.setItem(KEY, JSON.stringify(clean));
}

// Build tree: attach children to parents, return only root items
export function buildTree(items: Item[]): Item[] {
  const map = new Map<string, Item>();
  for (const item of items) {
    map.set(item.id, { ...item, children: [] });
  }
  const roots: Item[] = [];
  for (const item of map.values()) {
    if (item.parentId && map.has(item.parentId)) {
      map.get(item.parentId)!.children!.push(item);
    } else {
      roots.push(item);
    }
  }
  return roots;
}

// Calculate total amount in CNY for an item including all descendants
export function calcItemTotal(item: Item, rates: ExchangeRates): number {
  const selfAmount = toCNY(item.amount, item.currency, rates);
  const childrenTotal = (item.children ?? []).reduce(
    (sum, child) => sum + calcItemTotal(child, rates),
    0,
  );
  // If item has children, its total is self + children
  return selfAmount + childrenTotal;
}

// Sort items by total amount (descending), recursively sort children too
export function sortByAmount(items: Item[], rates: ExchangeRates): Item[] {
  return items
    .map((item) => ({
      ...item,
      children: item.children ? sortByAmount(item.children, rates) : [],
    }))
    .sort((a, b) => calcItemTotal(b, rates) - calcItemTotal(a, rates));
}

export function useFinance() {
  const [items, setItems] = useState<Item[]>([]);
  const [rates, setRatesState] = useState<ExchangeRates>(DEFAULT_RATES);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setItems(load());
    setRatesState(loadRates());
    setReady(true);
  }, []);

  const persist = useCallback((next: Item[]) => {
    setItems(next);
    save(next);
  }, []);

  const add = useCallback(
    (
      category: Category,
      name: string,
      amount: number,
      currency: Currency = "CNY",
      parentId?: string,
      note?: string,
    ) => {
      const item: Item = {
        id: crypto.randomUUID(),
        category,
        name,
        amount,
        currency,
        note,
        parentId,
        updatedAt: Date.now(),
      };
      persist([...load(), item]);
    },
    [persist],
  );

  const update = useCallback(
    (id: string, patch: Partial<Omit<Item, "id" | "children">>) => {
      const next = load().map((i) => (i.id === id ? { ...i, ...patch, updatedAt: Date.now() } : i));
      persist(next);
    },
    [persist],
  );

  const remove = useCallback(
    (id: string) => {
      // Remove item and all descendants
      const all = load();
      const toRemove = new Set<string>();
      toRemove.add(id);
      // BFS to find all descendants
      let changed = true;
      while (changed) {
        changed = false;
        for (const item of all) {
          if (item.parentId && toRemove.has(item.parentId) && !toRemove.has(item.id)) {
            toRemove.add(item.id);
            changed = true;
          }
        }
      }
      persist(all.filter((i) => !toRemove.has(i.id)));
    },
    [persist],
  );

  const replaceAll = useCallback(
    (next: Item[]) => {
      const cleaned = next.map((i) => ({
        id: i.id || crypto.randomUUID(),
        category: i.category,
        name: String(i.name ?? ""),
        amount: Number(i.amount) || 0,
        currency: (i.currency || "CNY") as Currency,
        note: i.note,
        parentId: i.parentId,
        updatedAt: i.updatedAt || Date.now(),
        icon: normalizeIcon(i.icon),
        group: normalizeGroup(i.group),
      }));
      persist(cleaned);
    },
    [persist],
  );

  const updateRates = useCallback((newRates: Partial<ExchangeRates>) => {
    const merged = { ...loadRates(), ...newRates };
    setRatesState(merged);
    saveRates(merged);
  }, []);

  return { items, rates, ready, add, update, remove, replaceAll, updateRates };
}

export const CATEGORY_META: Record<Category, { label: string; tone: string; description: string }> =
  {
    investment: {
      label: "投资",
      tone: "var(--cat-investment)",
      description: "股票、基金、加密货币等",
    },
    cash: {
      label: "现金",
      tone: "var(--cat-cash)",
      description: "微信、支付宝、银行卡余额",
    },
    frozen: {
      label: "冻结",
      tone: "var(--cat-frozen)",
      description: "外借、公积金、押金等暂不可动用",
    },
    liability: {
      label: "负债",
      tone: "var(--cat-liability)",
      description: "借款、代持、信用卡欠款",
    },
  };

export const CURRENCY_SYMBOLS: Record<Currency, string> = {
  CNY: "¥",
  USD: "$",
  HKD: "HK$",
};

export function summarize(items: Item[], rates: ExchangeRates) {
  // Only sum root-level items to avoid double-counting
  const rootItems = items.filter((i) => !i.parentId);
  const tree = buildTree(items);

  const sumCategory = (cat: Category) => {
    const catRoots = tree.filter((i) => i.category === cat);
    return catRoots.reduce((sum, item) => sum + calcItemTotal(item, rates), 0);
  };

  const cash = sumCategory("cash");
  const investment = sumCategory("investment");
  const frozen = sumCategory("frozen");
  const liability = sumCategory("liability");
  const usable = cash + investment;
  const broad = cash + investment + frozen;
  const net = broad - liability;
  return { cash, investment, frozen, liability, usable, broad, net };
}

export function formatMoney(n: number, currency: Currency = "CNY") {
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  const symbol = CURRENCY_SYMBOLS[currency];
  return sign + symbol + abs.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
}

// --- Historical snapshots (types) ---

export type SummaryKey =
  | "net"
  | "cash"
  | "investment"
  | "frozen"
  | "liability"
  | "usable"
  | "broad";

export interface Summary {
  cash: number;
  investment: number;
  frozen: number;
  liability: number;
  usable: number;
  broad: number;
  net: number;
}

export interface SnapshotItem {
  id: string;
  name: string; // redundantly stored: survives item deletion
  category: Category; // redundantly stored
  cnyAmount: number; // self amount converted to CNY (excludes children)
  parentId?: string; // redundantly stored
}

export interface DailySnapshot {
  date: string; // "YYYY-MM-DD" in local timezone
  capturedAt: number; // Date.now() at capture
  summary: Summary;
  items: SnapshotItem[];
}

export interface Delta {
  absolute: number; // CNY, can be negative
  percent: number; // e.g. 0.019 means +1.9%
  baselineDate: string; // YYYY-MM-DD of the baseline snapshot used
}

export interface Point {
  date: string; // YYYY-MM-DD
  value: number; // CNY
}

export interface ItemChange {
  id: string;
  name: string;
  category: Category;
  kind: "added" | "removed" | "changed" | "unchanged";
  before: number; // CNY, 0 if added
  after: number; // CNY, 0 if removed
  delta: number; // after - before
}

export interface SnapshotDiff {
  summaryDelta: Record<SummaryKey, number>; // b.summary[k] - a.summary[k]
  itemChanges: ItemChange[];
}

// --- Historical snapshots (helpers) ---

// Derive YYYY-MM-DD from a Date in the LOCAL timezone.
// Intentionally avoids toISOString (which is UTC-based) so that e.g. 2am local
// on Jan 5 still resolves to "2025-01-05", not the UTC-shifted previous day.
function toDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// Build a DailySnapshot from the current Item[] + ExchangeRates.
// Pure function: no side effects, no localStorage, no implicit Date.now()
// (the optional `now` parameter enables deterministic testing).
//
// Contract (see design §4.1):
//   - date         = toDateString(now ?? new Date())  -- local timezone
//   - capturedAt   = (now ?? new Date()).getTime()
//   - summary      = summarize(items, rates)          -- Summary consistency
//   - items.length = items.length                     -- 1:1 mapping; no dedup/reshape
//   - SnapshotItem.cnyAmount = toCNY(item.amount, item.currency, rates)
//     (SELF ONLY — intentionally does NOT aggregate children, unlike calcItemTotal.
//      Diff views rebuild aggregates at query time, so per-item fidelity matters here.)
//   - Redundantly stores id / name / category / parentId so historical snapshots
//     can still render meaningful info after the source Item is deleted
//     (see design Decision 2 / R6.1). Original amount/currency are NOT stored.
export function buildSnapshot(items: Item[], rates: ExchangeRates, now?: Date): DailySnapshot {
  const captureTime = now ?? new Date();
  return {
    date: toDateString(captureTime),
    capturedAt: captureTime.getTime(),
    summary: summarize(items, rates),
    items: items.map((item) => ({
      id: item.id,
      name: item.name,
      category: item.category,
      cnyAmount: toCNY(item.amount, item.currency, rates),
      parentId: item.parentId,
    })),
  };
}

// Compute the delta for a SummaryKey between the latest snapshot and a baseline
// snapshot chosen according to the month/year cutoff (see design §4.2).
// Pure function: no side effects; `now` is injectable for deterministic testing.
//
// Contract:
//   - Precondition: `snapshots` is sorted ascending by `date` (caller guarantees).
//   - Baseline date:
//       cutoff === "month" → first day of the current month (YYYY-MM-01)
//       cutoff === "year"  → first day of the current year  (YYYY-01-01)
//     Both derived via toDateString(new Date(y, m, 1)) so local timezone wins.
//   - Baseline snapshot selection (strictly in this order):
//       1) the snapshot whose `date === baselineDate`
//       2) otherwise the snapshot with the largest `date < baselineDate`
//       3) otherwise (all snapshot dates >= baselineDate) → snapshots[0]
//   - latest = snapshots.at(-1)
//   - Returns null iff snapshots is empty, OR latest === baseline
//     (same snapshot — nothing meaningful to compare against).
//   - absolute = latest.summary[key] - baseline.summary[key]
//   - percent  = baseline.summary[key] === 0 ? 0 : absolute / Math.abs(baseline.summary[key])
//     (guards against NaN / Infinity when baseline is 0)
//   - baselineDate = baseline.date
export function calcDelta(
  snapshots: DailySnapshot[],
  key: SummaryKey,
  cutoff: "month" | "year",
  now?: Date,
): Delta | null {
  if (snapshots.length === 0) return null;

  const reference = now ?? new Date();
  const baselineDate =
    cutoff === "month"
      ? toDateString(new Date(reference.getFullYear(), reference.getMonth(), 1))
      : toDateString(new Date(reference.getFullYear(), 0, 1));

  // 1) exact match on baseline date
  let baseline: DailySnapshot | undefined = snapshots.find((s) => s.date === baselineDate);

  // 2) fallback: largest date strictly before baseline
  //    (snapshots are sorted ascending, so the last one < baselineDate is the newest before cutoff)
  if (!baseline) {
    for (let i = snapshots.length - 1; i >= 0; i--) {
      if (snapshots[i].date < baselineDate) {
        baseline = snapshots[i];
        break;
      }
    }
  }

  // 3) final fallback: earliest snapshot (all snapshots are after cutoff)
  if (!baseline) {
    baseline = snapshots[0];
  }

  const latest = snapshots[snapshots.length - 1];
  if (latest === baseline) return null;

  const baselineValue = baseline.summary[key];
  const absolute = latest.summary[key] - baselineValue;
  const percent = baselineValue === 0 ? 0 : absolute / Math.abs(baselineValue);

  return {
    absolute,
    percent,
    baselineDate: baseline.date,
  };
}

// Diff two DailySnapshots into a SnapshotDiff (see design §4.3).
// Pure function: no side effects. Typically `a.date <= b.date`, but not enforced.
//
// Contract:
//   - summaryDelta[k] === b.summary[k] - a.summary[k] for every SummaryKey.
//   - Items are paired by `id` using a Map for O(n) lookup:
//       id in a only           → kind: "removed",   before = a.cnyAmount, after = 0, delta = -before
//       id in b only           → kind: "added",     before = 0, after = b.cnyAmount, delta = after
//       id in both, !== amount → kind: "changed",   delta = after - before
//       id in both, === amount → kind: "unchanged", delta = 0
//   - `name` / `category` prefer b (latest view); fall back to a when the id is
//     only present in a (so removed items still render their last-known metadata
//     — see requirement R5.8 / R6.1).
//
// Invariant (design §10.5 symmetry):
//   diffSnapshots(a, b).summaryDelta[k] === -diffSnapshots(b, a).summaryDelta[k]
export function diffSnapshots(a: DailySnapshot, b: DailySnapshot): SnapshotDiff {
  const summaryKeys: SummaryKey[] = [
    "net",
    "cash",
    "investment",
    "frozen",
    "liability",
    "usable",
    "broad",
  ];
  const summaryDelta = {} as Record<SummaryKey, number>;
  for (const k of summaryKeys) {
    summaryDelta[k] = b.summary[k] - a.summary[k];
  }

  const aMap = new Map<string, SnapshotItem>();
  for (const item of a.items) aMap.set(item.id, item);
  const bMap = new Map<string, SnapshotItem>();
  for (const item of b.items) bMap.set(item.id, item);

  const ids = new Set<string>();
  for (const id of aMap.keys()) ids.add(id);
  for (const id of bMap.keys()) ids.add(id);

  const itemChanges: ItemChange[] = [];
  for (const id of ids) {
    const ai = aMap.get(id);
    const bi = bMap.get(id);
    // name / category prefer b; fall back to a (covers removed items).
    const name = bi?.name ?? ai!.name;
    const category = bi?.category ?? ai!.category;

    if (ai && !bi) {
      itemChanges.push({
        id,
        name,
        category,
        kind: "removed",
        before: ai.cnyAmount,
        after: 0,
        delta: -ai.cnyAmount,
      });
    } else if (!ai && bi) {
      itemChanges.push({
        id,
        name,
        category,
        kind: "added",
        before: 0,
        after: bi.cnyAmount,
        delta: bi.cnyAmount,
      });
    } else if (ai && bi) {
      const before = ai.cnyAmount;
      const after = bi.cnyAmount;
      const delta = after - before;
      itemChanges.push({
        id,
        name,
        category,
        kind: delta === 0 ? "unchanged" : "changed",
        before,
        after,
        delta,
      });
    }
  }

  return { summaryDelta, itemChanges };
}

// Extract a time-series `{ date, value }[]` for a SummaryKey within a sliding
// window (see design §4.4). Pure function: no side effects; `now` is injectable
// for deterministic testing.
//
// Contract:
//   - Precondition: `snapshots` is sorted ascending by `date` (caller guarantees —
//     same convention as calcDelta).
//   - Postcondition: returned array is strictly ascending by `date`, with
//     `value === snapshot.summary[key]`.
//   - Window days: 7d=7, 30d=30, 90d=90, 1y=365, all=no filtering.
//   - Filter rule (when range !== "all"): keep points where
//       snapshot.date >= toDateString(new Date(now - windowDays * 86400000)).
//     Boundary is inclusive on the lower end (uses string comparison on YYYY-MM-DD,
//     which is lexicographically equivalent to chronological order).
//   - Empty array when snapshots is empty OR window has no data.
export function extractSeries(
  snapshots: DailySnapshot[],
  key: SummaryKey,
  range: "7d" | "30d" | "90d" | "1y" | "all",
  now?: Date,
): Point[] {
  if (snapshots.length === 0) return [];

  const mapToPoint = (s: DailySnapshot): Point => ({
    date: s.date,
    value: s.summary[key],
  });

  if (range === "all") {
    return snapshots.map(mapToPoint);
  }

  const windowDays = range === "7d" ? 7 : range === "30d" ? 30 : range === "90d" ? 90 : 365;
  const reference = now ?? new Date();
  const threshold = toDateString(new Date(reference.getTime() - windowDays * 86400000));

  return snapshots.filter((s) => s.date >= threshold).map(mapToPoint);
}
// --- Historical snapshots (hook) ---

// Read snapshots from localStorage. SSR-safe (returns [] when window undefined).
// JSON.parse failures silently degrade to [] (no toast, no throw).
function loadSnapshots(): DailySnapshot[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(SNAP_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as DailySnapshot[];
  } catch {
    return [];
  }
}

// Persist snapshots to localStorage. Swallows QuotaExceededError with console.warn
// (static degrade — no toast per Non-Goal #6).
function saveSnapshots(snapshots: DailySnapshot[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SNAP_KEY, JSON.stringify(snapshots));
  } catch (err) {
    console.warn("[snapshots] failed to persist:", err);
  }
}

// useSnapshots — historical snapshot store.
//
// Layering: this hook is decoupled from `useFinance`; the caller threads
// `items` / `rates` / `ready` in so that the effect pipeline stays unidirectional
// and testable.
export function useSnapshots(
  items: Item[],
  rates: ExchangeRates,
  ready: boolean,
): {
  snapshots: DailySnapshot[];
  latest: DailySnapshot | null;
  sparklineFor: (key: SummaryKey) => number[];
  deltaSince: (cutoff: "month" | "year") => Delta | null;
  seriesFor: (key: SummaryKey, range: "7d" | "30d" | "90d" | "1y" | "all") => Point[];
  diff: (dateA: string, dateB: string) => SnapshotDiff | null;
  clearAll: () => void;
} {
  const [snapshots, setSnapshots] = useState<DailySnapshot[]>([]);

  // Mount: read localStorage once. SSR-safe.
  useEffect(() => {
    setSnapshots(loadSnapshots());
  }, []);

  // Debounced today-snapshot capture. Fires 2s after items/rates settle.
  // Guards: skip when !ready, skip when items is empty, SSR-safe.
  // Behavior: if last snapshot is today → replace; else append.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!ready) return;
    if (items.length === 0) return;

    const timer = setTimeout(() => {
      const snap = buildSnapshot(items, rates);
      setSnapshots((prev) => {
        const next =
          prev.length > 0 && prev[prev.length - 1].date === snap.date
            ? [...prev.slice(0, -1), snap]
            : [...prev, snap];
        saveSnapshots(next);
        return next;
      });
    }, 2000);

    return () => clearTimeout(timer);
  }, [items, rates, ready]);

  const clearAll = useCallback(() => {
    setSnapshots([]);
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem(SNAP_KEY);
      } catch {
        // ignore
      }
    }
  }, []);

  // Selectors — all memoized against snapshots.
  const latest = useMemo<DailySnapshot | null>(
    () => (snapshots.length > 0 ? snapshots[snapshots.length - 1] : null),
    [snapshots],
  );

  const sparklineFor = useCallback(
    (key: SummaryKey): number[] => extractSeries(snapshots, key, "30d").map((p) => p.value),
    [snapshots],
  );

  // Design §5.2 fix: hard-code "net" for MVP; signature intentionally omits `key`
  // to avoid premature generalization (YAGNI).
  const deltaSince = useCallback(
    (cutoff: "month" | "year"): Delta | null => calcDelta(snapshots, "net", cutoff),
    [snapshots],
  );

  const seriesFor = useCallback(
    (key: SummaryKey, range: "7d" | "30d" | "90d" | "1y" | "all"): Point[] =>
      extractSeries(snapshots, key, range),
    [snapshots],
  );

  const diff = useCallback(
    (dateA: string, dateB: string): SnapshotDiff | null => {
      if (dateA === dateB) return null;
      const a = snapshots.find((s) => s.date === dateA);
      const b = snapshots.find((s) => s.date === dateB);
      if (!a || !b) return null;
      return diffSnapshots(a, b);
    },
    [snapshots],
  );

  return {
    snapshots,
    latest,
    sparklineFor,
    deltaSince,
    seriesFor,
    diff,
    clearAll,
  };
}

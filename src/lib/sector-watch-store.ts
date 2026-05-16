// Sector Watch store: types and constants.
//
// This module defines the data layer for the "赛道地图" (Sector Watch) feature,
// which is fully decoupled from the existing finance dashboard module. Per
// requirements §Req 2 and design §Data Models, the entire state is persisted
// as a single JSON object under the key "sector-watch-v1".
//
// Subsequent tasks (1.2~1.7) will add load/save/seed/migrate, assertInvariants,
// CRUD pure functions, and the useSectorWatch hook.

// --- Heat ---

/**
 * 4-level heat enum used for chip visualization and sort ranking.
 * Visual mapping is defined in src/styles.css via --heat-* CSS tokens.
 */
export type Heat = "hot" | "high" | "mid" | "base";

/**
 * Sort weight for heat. Higher rank renders earlier within a sector bucket.
 * See requirements §Req 3 PROP-Heat-Order and design §Algorithmic Pseudocode.
 */
export const HEAT_RANK: Record<Heat, number> = {
  hot: 3,
  high: 2,
  mid: 1,
  base: 0,
};

// --- Storage keys ---

/** localStorage key for the entire SectorWatchState JSON blob. */
export const STORAGE_KEY = "sector-watch-v1";

/** Reserved id for the builtin "全部" group (INV-7). */
export const ALL_GROUP_ID = "all";

// --- Entities ---

/**
 * A sector (赛道). The `builtin` flag only marks seed-provided sectors and does
 * NOT lock rename/delete operations — the only protected builtin resource is
 * the `Group_All` (see INV-7).
 */
export interface Sector {
  id: string;
  name: string;
  order: number;
  builtin?: boolean;
}

/**
 * A tracked stock entry. `ticker` is always normalized to trimmed uppercase
 * (INV-8). `note` is reserved in the data model but intentionally not surfaced
 * in the MVP UI (see requirements §Req 14.2).
 */
export interface Stock {
  id: string;
  ticker: string;
  name?: string;
  sectorId: string;
  heat: Heat;
  note?: string;
  sortOrder?: number;
  updatedAt: number;
}

/**
 * A group (filter view) over the global stock pool. `tickerIds` references
 * Stock.id values (NOT raw ticker strings). The builtin "all" group has
 * `tickerIds` ignored at render time (it represents "no filter").
 */
export interface Group {
  id: string;
  name: string;
  tickerIds: string[];
  builtin?: boolean;
}

/**
 * Full in-memory state, persisted as a single JSON object. Invariants:
 *  - groups always contains exactly one builtin group with id === ALL_GROUP_ID
 *    (INV-7)
 *  - activeGroupId always references an existing group; otherwise self-heals
 *    to ALL_GROUP_ID (INV-4)
 */
export interface SectorWatchState {
  sectors: Sector[];
  stocks: Stock[];
  groups: Group[];
  activeGroupId: string;
}

// --- Form values ---

/**
 * StockEditDialog form payload. `ticker` is expected to be normalized
 * (trimmed + uppercased) by the store layer on write (INV-8); the dialog may
 * pass a raw user string.
 */
export interface StockFormValues {
  ticker: string;
  name?: string;
  sectorId: string;
  heat: Heat;
}

/**
 * GroupEditDialog form payload. `tickerIds` may transiently include ids that
 * are no longer valid; the render-time derivation filters dangling ids per
 * INV-3, so write paths do not need to eagerly clean them up.
 */
export interface GroupFormValues {
  name: string;
  tickerIds: string[];
}

// --- Remove sector strategy ---

/**
 * Strategy descriptor for `removeSector`. When the target sector still has
 * stocks, only "move" or "cascade" are accepted; "delete-empty" is rejected
 * with an error (INV-6).
 */
export type RemoveSectorPlan =
  | { strategy: "delete-empty" }
  | { strategy: "move"; targetSectorId: string }
  | { strategy: "cascade" };

// --- Result helper ---

/**
 * Discriminated-union result type used by store write operations that may
 * fail validation (e.g. duplicate ticker, invalid sector). Avoids throwing
 * across the data layer boundary.
 */
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

import { toast } from "sonner";

// --- Persistence ---

/**
 * Persist the entire SectorWatchState to localStorage as a single JSON blob.
 * SSR-safe: no-op when `window` is undefined.
 *
 * On serialization / quota errors:
 *  - logs a console.warn for debugging
 *  - surfaces a sonner toast "赛道地图保存失败"
 *
 * The in-memory state is NOT rolled back; the caller continues with the
 * unsaved update so the current session remains usable.
 */
export function save(state: SectorWatchState): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn("[sector-watch] failed to persist:", err);
    toast.error("赛道地图保存失败");
  }
}

/**
 * Read SectorWatchState from localStorage.
 *
 *  - SSR (`typeof window === "undefined"`): returns an in-memory seed without
 *    persisting (no localStorage access).
 *  - First visit (key missing): seeds default data and persists.
 *  - Corrupted JSON or unrecoverable structure: falls back to seed(true) and
 *    overwrites the bad value, with a console.warn for debugging. Intentionally
 *    no toast (avoids surprising users on first load).
 */
export function load(): SectorWatchState {
  if (typeof window === "undefined") return seed(false);

  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) return seed(true);

  try {
    const parsed: unknown = JSON.parse(raw);
    return migrate(parsed);
  } catch (err) {
    console.warn("[sector-watch] failed to load, falling back to seed:", err);
    return seed(true);
  }
}

// --- Migration ---

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isHeat(value: unknown): value is Heat {
  return value === "hot" || value === "high" || value === "mid" || value === "base";
}

/**
 * Self-healing parse of an arbitrary persisted blob into a valid SectorWatchState.
 *
 *  - Throws when the top-level shape is unsalvageable (not an object, sectors
 *    not an array). The caller (`load`) catches and falls back to `seed`.
 *  - Otherwise heals individual records:
 *      • drops malformed sector entries (missing id / name / order)
 *      • drops malformed stock entries; rehomes valid stocks whose sectorId
 *        is dangling to sectors[0] (or drops them if sectors is empty)
 *      • normalizes stock.ticker via .trim().toUpperCase() (INV-8)
 *      • on duplicate tickers (case-insensitive) keeps the entry with the
 *        largest updatedAt (INV-1)
 *      • coerces invalid heat values to "base"
 *      • ensures the builtin "all" group always exists (INV-7); other groups
 *        are preserved as-is — group.tickerIds are NOT cleaned here, the
 *        derived render layer self-heals dangling ids per INV-3
 *      • resets activeGroupId to ALL_GROUP_ID when it doesn't reference an
 *        existing group (INV-4)
 */
export function migrate(parsed: unknown): SectorWatchState {
  if (!isPlainObject(parsed)) {
    throw new Error("[sector-watch] migrate: top-level value is not a plain object");
  }
  if (!Array.isArray(parsed.sectors)) {
    throw new Error("[sector-watch] migrate: sectors is not an array");
  }

  // --- sectors ---
  const sectors: Sector[] = [];
  for (const raw of parsed.sectors) {
    if (!isPlainObject(raw)) continue;
    if (
      typeof raw.id !== "string" ||
      typeof raw.name !== "string" ||
      typeof raw.order !== "number"
    ) {
      continue;
    }
    const sector: Sector = {
      id: raw.id,
      name: raw.name,
      order: raw.order,
    };
    if (raw.builtin === true) sector.builtin = true;
    sectors.push(sector);
  }

  const sectorIdSet = new Set(sectors.map((s) => s.id));
  const fallbackSectorId = sectors[0]?.id;

  // --- stocks ---
  // Use a Map keyed by upper-cased ticker so duplicates collapse to the entry
  // with the largest updatedAt (INV-1 healing).
  const rawStocks: unknown[] = Array.isArray(parsed.stocks) ? parsed.stocks : [];
  const stockByTicker = new Map<string, Stock>();
  for (const raw of rawStocks) {
    if (!isPlainObject(raw)) continue;
    if (typeof raw.id !== "string") continue;
    if (typeof raw.ticker !== "string") continue;

    const ticker = raw.ticker.trim().toUpperCase(); // INV-8
    if (ticker.length === 0) continue;

    let sectorId: string;
    if (typeof raw.sectorId === "string" && sectorIdSet.has(raw.sectorId)) {
      sectorId = raw.sectorId;
    } else if (fallbackSectorId !== undefined) {
      sectorId = fallbackSectorId; // dangling sectorId → migrate to sectors[0]
    } else {
      continue; // sectors empty → drop the stock entirely
    }

    const heat: Heat = isHeat(raw.heat) ? raw.heat : "base";
    const updatedAt = typeof raw.updatedAt === "number" ? raw.updatedAt : 0;

    const candidate: Stock = {
      id: raw.id,
      ticker,
      sectorId,
      heat,
      updatedAt,
    };
    if (typeof raw.name === "string" && raw.name.trim().length > 0) {
      candidate.name = raw.name;
    }
    if (typeof raw.note === "string" && raw.note.length > 0) {
      candidate.note = raw.note;
    }
    if (typeof raw.sortOrder === "number") {
      candidate.sortOrder = raw.sortOrder;
    }

    const existing = stockByTicker.get(ticker);
    if (existing === undefined || candidate.updatedAt >= existing.updatedAt) {
      stockByTicker.set(ticker, candidate);
    }
  }
  const stocks: Stock[] = Array.from(stockByTicker.values());

  // --- groups ---
  // Preserve user-defined groups (without cleaning dangling tickerIds — INV-3
  // self-heals at the derived layer). Always re-establish a canonical builtin
  // "all" group to satisfy INV-7.
  const rawGroups: unknown[] = Array.isArray(parsed.groups) ? parsed.groups : [];
  const customGroups: Group[] = [];
  for (const raw of rawGroups) {
    if (!isPlainObject(raw)) continue;
    if (typeof raw.id !== "string" || typeof raw.name !== "string") continue;
    if (raw.id === ALL_GROUP_ID) {
      // The canonical builtin "all" is always re-instantiated below; ignore
      // any persisted variant to enforce INV-7 (id, name, builtin all fixed).
      continue;
    }
    const tickerIds: string[] = Array.isArray(raw.tickerIds)
      ? raw.tickerIds.filter((id): id is string => typeof id === "string")
      : [];
    const group: Group = {
      id: raw.id,
      name: raw.name,
      tickerIds,
    };
    if (raw.builtin === true) group.builtin = true;
    customGroups.push(group);
  }
  // INV-7: builtin "all" is always present, always first, with canonical name.
  const groups: Group[] = [
    { id: ALL_GROUP_ID, name: "全部", tickerIds: [], builtin: true },
    ...customGroups,
  ];

  // --- activeGroupId ---
  const groupIdSet = new Set(groups.map((g) => g.id));
  const activeGroupId =
    typeof parsed.activeGroupId === "string" && groupIdSet.has(parsed.activeGroupId)
      ? parsed.activeGroupId
      : ALL_GROUP_ID; // INV-4

  return { sectors, stocks, groups, activeGroupId };
}

// --- Seed ---

/**
 * Seed data derived from the user's actual watchlist configuration.
 * Each entry: [order, sectorName, builtin, stocks[]]
 * Each stock: [ticker, heat, name?, sortOrder?]
 */
type SeedStock = readonly [
  ticker: string,
  heat: Heat,
  name?: string,
  sortOrder?: number,
];

type SeedSectorEntry = readonly [
  order: number,
  name: string,
  builtin: boolean,
  stocks: readonly SeedStock[],
];

const SEED_SECTORS: readonly SeedSectorEntry[] = [
  [0, "太空", true, [
    ["RKLB", "hot"],
    ["SPACEX", "hot"],
    ["SATS", "hot"],
    ["RDW", "high"],
    ["BA", "base"],
  ]],
  [1, "AI 硬件/算力", true, [
    ["NVDA", "hot", "NVIDIA", 0],
    ["CBRS", "hot", "Cerebras", 1],
    ["AMD", "high", undefined, 2],
    ["AVGO", "high", undefined, 3],
    ["MRVL", "mid", undefined, 4],
    ["TSM", "mid", undefined, 5],
  ]],
  [2, "存储", true, [
    ["MU", "hot", "美光科技"],
    ["SNDK", "hot", "闪迪"],
    ["SK", "high", "海力士"],
  ]],
  [3, "光通信", true, [
    ["LITE", "hot", "Lumentum"],
    ["NOK", "mid"],
  ]],
  [4, "AI 云", true, [
    ["ORCL", "hot", undefined, 0],
    ["MSFT", "hot", undefined, 1],
    ["META", "high", undefined, 2],
    ["GOOG", "high", undefined, 3],
    ["AMZN", "mid"],
  ]],
  [5, "端侧 AI / 芯片", true, [
    ["INTC", "hot", "Intel"],
    ["SMCI", "high"],
    ["QCOM", "mid"],
  ]],
  [6, "能源/电力(AI 配套)", true, [
    ["OKLO", "hot", undefined, 0],
    ["ETN", "high", undefined, 1],
    ["GEV", "high", undefined, 2],
    ["VST", "high", undefined, 3],
    ["SMR", "mid", undefined, 4],
  ]],
  [7, "Neo Cloud", false, [
    ["NBIS", "hot", "Nebius Group"],
    ["CRWV", "hot"],
    ["IREN", "high"],
  ]],
  [8, "生物医药/AI 制药", true, [
    ["NVO", "hot"],
    ["RXRX", "high"],
    ["TEM", "high"],
    ["HUMA", "mid"],
  ]],
  [9, "加密货币", true, [
    ["CRCL", "hot"],
    ["MSTR", "high", "MicroStrategy"],
  ]],
  [10, "量子计算", true, [
    ["IONQ", "hot"],
    ["QBTS", "high"],
    ["RGTI", "high"],
  ]],
  [11, "AI 软件", true, [
    ["NOW", "high"],
    ["RDDT", "mid"],
    ["ADBE", "mid"],
    ["SAP", "mid"],
  ]],
  [12, "消费/防御", true, [
    ["MCD", "mid"],
  ]],
  [13, "金融科技", true, [
    ["SOFI", "high"],
  ]],
  [14, "元宇宙/游戏", true, [
    ["RBLX", "mid"],
  ]],
  [15, "半导体(液冷/PCB)", true, []],
];

/** Pre-defined custom groups (empty tickerIds — user populates via UI). */
const SEED_GROUPS: readonly { name: string }[] = [
  { name: "Ace 持仓" },
  { name: "Neu Cloud" },
];

/**
 * Build a fresh default state and optionally persist it.
 *
 *  - When `persist === true` AND running in a browser, immediately writes to
 *    localStorage. This is the path used on first visit.
 *  - When `persist === false` OR running on the server, the state is returned
 *    in-memory without any side effect (SSR safety per requirements §Req 10).
 */
export function seed(persist: boolean): SectorWatchState {
  const now = Date.now();

  const sectors: Sector[] = SEED_SECTORS.map(([order, name, builtin]) => ({
    id: crypto.randomUUID(),
    name,
    order,
    ...(builtin ? { builtin: true } : {}),
  }));

  // Map sector order -> id for stable lookup while assembling stocks.
  const sectorIdByOrder = new Map<number, string>();
  sectors.forEach((sector) => sectorIdByOrder.set(sector.order, sector.id));

  const stocks: Stock[] = [];
  for (const [order, , , seedStocks] of SEED_SECTORS) {
    const sectorId = sectorIdByOrder.get(order);
    if (sectorId === undefined) continue;
    for (const entry of seedStocks) {
      const [ticker, heat, name, sortOrder] = entry;
      const stock: Stock = {
        id: crypto.randomUUID(),
        ticker,
        sectorId,
        heat,
        updatedAt: now,
      };
      if (name) stock.name = name;
      if (sortOrder !== undefined) stock.sortOrder = sortOrder;
      stocks.push(stock);
    }
  }

  const groups: Group[] = [
    { id: ALL_GROUP_ID, name: "全部", tickerIds: [], builtin: true },
    ...SEED_GROUPS.map((g) => ({
      id: crypto.randomUUID(),
      name: g.name,
      tickerIds: [] as string[],
    })),
  ];

  const state: SectorWatchState = {
    sectors,
    stocks,
    groups,
    activeGroupId: ALL_GROUP_ID,
  };

  if (persist && typeof window !== "undefined") {
    save(state);
  }
  return state;
}

// --- Invariants ---

/**
 * Runtime contract check for SectorWatchState. Must be called by every store
 * write path before persisting (design §Algorithmic Pseudocode / requirements
 * §Req 3).
 *
 * Behavior:
 *  - INV-1 (ticker uniqueness, case-insensitive): throws on duplicate.
 *  - INV-2 (sector reference integrity): throws when any stock.sectorId is
 *    not present in state.sectors.
 *  - INV-7 (builtin "all" group): throws when the canonical group with
 *    id === ALL_GROUP_ID, builtin === true, name === "全部" is missing.
 *  - INV-4 (activeGroupId membership): SELF-HEALING. When activeGroupId
 *    does not reference any existing group, mutates `state.activeGroupId`
 *    in place to ALL_GROUP_ID. This is the only mutation this function
 *    is permitted to perform.
 *  - INV-3 is intentionally NOT enforced here; dangling group.tickerIds
 *    are filtered at the derived render layer.
 *
 * Error messages are prefixed with "INV-X 违反:" for debuggability.
 */
export function assertInvariants(state: SectorWatchState): void {
  // INV-1: ticker case-insensitive uniqueness
  const seenTickers = new Set<string>();
  for (const stock of state.stocks) {
    const key = stock.ticker.toUpperCase();
    if (seenTickers.has(key)) {
      throw new Error(`INV-1 违反:duplicate ticker "${key}"`);
    }
    seenTickers.add(key);
  }

  // INV-2: every stock.sectorId must reference an existing sector
  const sectorIdSet = new Set(state.sectors.map((s) => s.id));
  for (const stock of state.stocks) {
    if (!sectorIdSet.has(stock.sectorId)) {
      throw new Error(
        `INV-2 违反:stock "${stock.ticker}" 引用了不存在的 sectorId "${stock.sectorId}"`,
      );
    }
  }

  // INV-7: builtin "all" group must always exist with canonical fields
  const allGroup = state.groups.find((g) => g.id === ALL_GROUP_ID);
  if (allGroup === undefined) {
    throw new Error(`INV-7 违反:缺少 builtin group "${ALL_GROUP_ID}"`);
  }
  if (allGroup.builtin !== true) {
    throw new Error(`INV-7 违反:group "${ALL_GROUP_ID}" 必须 builtin === true`);
  }
  if (allGroup.name !== "全部") {
    throw new Error(`INV-7 违反:group "${ALL_GROUP_ID}" 的 name 必须为 "全部"`);
  }

  // INV-4: activeGroupId must reference an existing group; self-heal otherwise
  if (!state.groups.some((g) => g.id === state.activeGroupId)) {
    state.activeGroupId = ALL_GROUP_ID;
  }
}

// --- Stock CRUD (pure functions) ---
//
// These are the pure data-layer primitives for adding / updating / removing
// stocks. They are side-effect free: no localStorage write, no toast, no
// useState. The `useSectorWatch` hook (task 1.7) will wrap them with state
// management and persistence.
//
// All functions are immutable — they construct new arrays/objects and never
// mutate the input `state`. Validation failures return a Result.ok=false
// without producing a derived state.
//
// Conventions:
//   - addStock / updateStock return Result<{ state, stock }, string> so the
//     caller can both update its state cell and reference the freshly created
//     or mutated stock entity (e.g. to focus the new chip).
//   - removeStock has no error path: deleting a missing id is a no-op that
//     returns the input state unchanged.

/**
 * Append a new stock to the pool.
 *
 * Validations (in order):
 *   1. INV-8: ticker is normalized to .trim().toUpperCase() before any check;
 *      after normalization it must be non-empty.
 *   2. INV-2: input.sectorId must reference an existing sector.
 *   3. INV-1: the normalized ticker must not collide (case-insensitively) with
 *      any existing stock.
 *
 * On success: returns a fresh state with the new stock appended, plus the new
 * stock entity. The input state is NOT mutated.
 *
 * On failure: returns { ok: false, error } and does not modify the input.
 */
export function addStock(
  state: SectorWatchState,
  input: StockFormValues,
): Result<{ state: SectorWatchState; stock: Stock }, string> {
  // INV-8 normalization happens first so subsequent checks see canonical form.
  const normalizedTicker = input.ticker.trim().toUpperCase();
  if (normalizedTicker.length === 0) {
    return { ok: false, error: "ticker 不能为空" };
  }

  // INV-2: sector reference integrity.
  if (!state.sectors.some((s) => s.id === input.sectorId)) {
    return { ok: false, error: `sectorId "${input.sectorId}" 不存在` };
  }

  // INV-1: case-insensitive ticker uniqueness across the whole pool.
  if (state.stocks.some((s) => s.ticker.toUpperCase() === normalizedTicker)) {
    return { ok: false, error: `ticker "${normalizedTicker}" 已存在` };
  }

  // Build the new stock. `name` is normalized to undefined when empty/blank,
  // matching the migrate() convention; `note` is not exposed via the form.
  const newStock: Stock = {
    id: crypto.randomUUID(),
    ticker: normalizedTicker,
    sectorId: input.sectorId,
    heat: input.heat,
    updatedAt: Date.now(),
  };
  const trimmedName = input.name?.trim();
  if (trimmedName !== undefined && trimmedName.length > 0) {
    newStock.name = trimmedName;
  }

  const nextState: SectorWatchState = {
    ...state,
    stocks: [...state.stocks, newStock],
  };
  // Defense in depth: catch any unexpected breakage of INV-1/2/4/7.
  assertInvariants(nextState);

  return { ok: true, value: { state: nextState, stock: newStock } };
}

/**
 * Update fields on an existing stock. Only fields explicitly present (not
 * undefined) on `patch` are considered; everything else is preserved.
 *
 * Validation rules:
 *   - INV-8: when patch.ticker is provided, it is normalized via
 *     .trim().toUpperCase() before any check; non-empty after normalization.
 *   - INV-1: a normalized ticker must not collide with any OTHER stock
 *     (the entry being updated is excluded from the uniqueness check, so
 *     resubmitting the same ticker is a no-op pass).
 *   - INV-2: when patch.sectorId is provided, the referenced sector must
 *     exist.
 *   - heat is replaced verbatim when present.
 *   - name: when patch.name is provided, it is trimmed; an empty trim clears
 *     the field. When omitted from the patch, the existing value is kept.
 *   - note is intentionally not patchable (not part of StockFormValues).
 *   - updatedAt is refreshed to Date.now() on every successful update,
 *     including no-op patches.
 *
 * Returns the new state and the updated stock entity on success; on failure,
 * returns { ok: false, error } and does not modify the input state.
 */
export function updateStock(
  state: SectorWatchState,
  id: string,
  patch: Partial<StockFormValues>,
): Result<{ state: SectorWatchState; stock: Stock }, string> {
  const existingIndex = state.stocks.findIndex((s) => s.id === id);
  if (existingIndex === -1) {
    return { ok: false, error: `stock id "${id}" 不存在` };
  }
  const existing = state.stocks[existingIndex];

  // Resolve next ticker (INV-8 + INV-1).
  let nextTicker = existing.ticker;
  if (patch.ticker !== undefined) {
    const normalized = patch.ticker.trim().toUpperCase();
    if (normalized.length === 0) {
      return { ok: false, error: "ticker 不能为空" };
    }
    const collision = state.stocks.some(
      (s, i) => i !== existingIndex && s.ticker.toUpperCase() === normalized,
    );
    if (collision) {
      return { ok: false, error: `ticker "${normalized}" 已存在` };
    }
    nextTicker = normalized;
  }

  // Resolve next sectorId (INV-2).
  let nextSectorId = existing.sectorId;
  if (patch.sectorId !== undefined) {
    if (!state.sectors.some((s) => s.id === patch.sectorId)) {
      return { ok: false, error: `sectorId "${patch.sectorId}" 不存在` };
    }
    nextSectorId = patch.sectorId;
  }

  // Resolve next name: explicit empty trim clears, omission preserves.
  let nextName: string | undefined;
  if (patch.name !== undefined) {
    const trimmed = patch.name.trim();
    nextName = trimmed.length > 0 ? trimmed : undefined;
  } else {
    nextName = existing.name;
  }

  const updated: Stock = {
    id: existing.id,
    ticker: nextTicker,
    sectorId: nextSectorId,
    heat: patch.heat ?? existing.heat,
    updatedAt: Date.now(),
  };
  if (nextName !== undefined) {
    updated.name = nextName;
  }
  // Preserve note (not in StockFormValues, so untouched by patch).
  if (existing.note !== undefined) {
    updated.note = existing.note;
  }

  const nextStocks = state.stocks.map((s, i) => (i === existingIndex ? updated : s));
  const nextState: SectorWatchState = { ...state, stocks: nextStocks };
  assertInvariants(nextState);

  return { ok: true, value: { state: nextState, stock: updated } };
}

/**
 * Remove a stock from the pool and cascade-delete its references from every
 * group's tickerIds (INV-5). When the id does not exist, the input state is
 * returned unchanged (idempotent no-op).
 *
 * Pure: no localStorage write, no toast. The caller is responsible for
 * persisting the returned state.
 */
export function removeStock(state: SectorWatchState, id: string): SectorWatchState {
  if (!state.stocks.some((s) => s.id === id)) {
    return state;
  }

  const nextStocks = state.stocks.filter((s) => s.id !== id);
  // INV-5: cascade-clean every group's tickerIds. Avoid allocating new group
  // objects when the group does not reference this id, to keep diffs minimal.
  const nextGroups = state.groups.map((g) =>
    g.tickerIds.includes(id) ? { ...g, tickerIds: g.tickerIds.filter((tid) => tid !== id) } : g,
  );

  const nextState: SectorWatchState = { ...state, stocks: nextStocks, groups: nextGroups };
  assertInvariants(nextState);
  return nextState;
}

// --- Stock reorder (pure function) ---

/**
 * Reorder stocks within a single sector by assigning `sortOrder` values based
 * on the provided ordered list of stock ids. Only stocks belonging to the
 * specified sector are affected. Stocks not in `orderedStockIds` retain their
 * existing sortOrder (or get a high fallback value).
 *
 * This enables manual within-sector drag reordering while preserving the
 * default heat-based sort for sectors that have never been manually reordered.
 */
export function reorderStocksInSector(
  state: SectorWatchState,
  sectorId: string,
  orderedStockIds: string[],
): SectorWatchState {
  const now = Date.now();
  const nextStocks = state.stocks.map((s) => {
    if (s.sectorId !== sectorId) return s;
    const idx = orderedStockIds.indexOf(s.id);
    if (idx === -1) return s;
    return { ...s, sortOrder: idx, updatedAt: now };
  });
  return { ...state, stocks: nextStocks };
}

/**
 * Batch-reorder sectors by assigning sequential `order` values (0, 1, 2, ...)
 * based on the provided id array. Sectors not in the array keep their existing
 * order. This is the correct way to persist a drag-and-drop reorder — calling
 * `updateSector` in a loop would suffer from stale-state closure issues.
 */
export function reorderSectors(
  state: SectorWatchState,
  orderedSectorIds: string[],
): SectorWatchState {
  const nextSectors = state.sectors.map((s) => {
    const idx = orderedSectorIds.indexOf(s.id);
    if (idx === -1) return s;
    if (s.order === idx) return s;
    return { ...s, order: idx };
  });
  // Only allocate a new state if something actually changed.
  if (nextSectors.every((s, i) => s === state.sectors[i])) return state;
  const nextState = { ...state, sectors: nextSectors };
  assertInvariants(nextState);
  return nextState;
}

// --- Sector CRUD (pure functions) ---
//
// Like the stock CRUD primitives above, these are pure: no localStorage write,
// no toast, no useState. The `useSectorWatch` hook (task 1.7) will wrap them
// with state management and persistence.
//
// Convention split (task 1.5):
//   - addSector / updateSector / moveSector return a fresh state directly and
//     throw on programmer-facing validation failures (the dialog form layer is
//     expected to validate before calling). This mirrors the input-validation
//     style of assertInvariants and keeps simple paths simple.
//   - removeSector returns Result<SectorWatchState, string> because its main
//     failure mode (INV-6: deleting a non-empty sector with the "delete-empty"
//     strategy) is a recoverable user-driven case, not a programmer bug.
//
// Sector name length cap is 64 characters per requirements §Req 7.3.

const SECTOR_NAME_MAX_LENGTH = 64;

/**
 * Validate a raw sector name and return the trimmed canonical form.
 * Throws Error when the name is empty (after trim) or exceeds the length cap.
 */
function normalizeSectorName(rawName: string): string {
  const trimmed = rawName.trim();
  if (trimmed.length === 0) {
    throw new Error("赛道名不能为空");
  }
  if (trimmed.length > SECTOR_NAME_MAX_LENGTH) {
    throw new Error(`赛道名长度不能超过 ${SECTOR_NAME_MAX_LENGTH} 个字符`);
  }
  return trimmed;
}

/**
 * Append a new sector to the pool.
 *
 * Behavior:
 *   - The name is trimmed and length-checked (≤ 64). On validation failure
 *     this function throws an Error rather than returning a Result, matching
 *     the task 1.5 contract.
 *   - The new sector's `order` is `max(state.sectors.map(s => s.order)) + 1`,
 *     or `0` when the sector list is empty. This keeps the new sector at the
 *     bottom of the list per requirements §Req 7.5.
 *   - `builtin` is intentionally omitted (left undefined): user-created
 *     sectors are not builtin.
 *
 * Returns both the new state and the freshly created sector entity, so the
 * caller (e.g. the `+ 新建赛道` inline path inside StockEditDialog) can
 * immediately reference the new sectorId.
 */
export function addSector(
  state: SectorWatchState,
  name: string,
): { state: SectorWatchState; sector: Sector } {
  const trimmedName = normalizeSectorName(name);

  const nextOrder =
    state.sectors.length === 0 ? 0 : Math.max(...state.sectors.map((s) => s.order)) + 1;

  const newSector: Sector = {
    id: crypto.randomUUID(),
    name: trimmedName,
    order: nextOrder,
  };

  const nextState: SectorWatchState = {
    ...state,
    sectors: [...state.sectors, newSector],
  };
  assertInvariants(nextState);

  return { state: nextState, sector: newSector };
}

/**
 * Update a sector's `name` and/or `order`. Other fields (id, builtin) are
 * never patchable.
 *
 * Behavior:
 *   - When `patch.name` is provided, it is trimmed and length-checked
 *     (≤ 64). Validation failure throws an Error.
 *   - When `patch.order` is provided, it replaces the existing order
 *     verbatim. Negative or non-integer values are accepted on purpose:
 *     the task allows floats so future `moveSector` strategies (e.g.
 *     median-insert) can use fractional orders.
 *   - When the id does not match any sector, the input state is returned
 *     unchanged (idempotent no-op). This mirrors removeStock's tolerance
 *     for missing ids.
 */
export function updateSector(
  state: SectorWatchState,
  id: string,
  patch: Partial<Pick<Sector, "name" | "order">>,
): SectorWatchState {
  const existingIndex = state.sectors.findIndex((s) => s.id === id);
  if (existingIndex === -1) {
    return state;
  }
  const existing = state.sectors[existingIndex];

  let nextName = existing.name;
  if (patch.name !== undefined) {
    nextName = normalizeSectorName(patch.name);
  }

  const nextOrder = patch.order !== undefined ? patch.order : existing.order;

  // Skip allocation when nothing actually changes.
  if (nextName === existing.name && nextOrder === existing.order) {
    return state;
  }

  const updated: Sector = {
    ...existing,
    name: nextName,
    order: nextOrder,
  };
  const nextSectors = state.sectors.map((s, i) => (i === existingIndex ? updated : s));
  const nextState: SectorWatchState = { ...state, sectors: nextSectors };
  assertInvariants(nextState);

  return nextState;
}

/**
 * Move a sector one slot up or down by swapping its `order` value with the
 * immediate neighbor in the order-asc-sorted list.
 *
 * Implementation choice (open question §4): adjacent-swap. This is the
 * simplest of the three candidates (adjacent-swap / full-reindex / fractional
 * insert) and is sufficient for the MVP UX of `↑` / `↓` buttons inside
 * SectorEditDialog.
 *
 * No-op cases (return input state unchanged):
 *   - id does not match any sector
 *   - first row + dir === "up"
 *   - last row + dir === "down"
 *
 * The function uses the order-asc index (NOT the array index) to determine
 * neighbors, so the move semantics are consistent with how the UI renders
 * sectors regardless of insertion order in the underlying array.
 */
export function moveSector(
  state: SectorWatchState,
  id: string,
  dir: "up" | "down",
): SectorWatchState {
  if (!state.sectors.some((s) => s.id === id)) {
    return state;
  }

  // Sort by order ascending to find positional neighbors. Stable enough for
  // adjacent-swap because we only consult `id` and `order` from the snapshot.
  const sortedByOrder = [...state.sectors].sort((a, b) => a.order - b.order);
  const positionIndex = sortedByOrder.findIndex((s) => s.id === id);

  // Edge guards: top row can't go up, bottom row can't go down.
  if (dir === "up" && positionIndex === 0) return state;
  if (dir === "down" && positionIndex === sortedByOrder.length - 1) return state;

  const neighborIndex = dir === "up" ? positionIndex - 1 : positionIndex + 1;
  const target = sortedByOrder[positionIndex];
  const neighbor = sortedByOrder[neighborIndex];

  // Swap the `order` values; everything else (name, builtin) is preserved.
  const nextSectors = state.sectors.map((s) => {
    if (s.id === target.id) return { ...s, order: neighbor.order };
    if (s.id === neighbor.id) return { ...s, order: target.order };
    return s;
  });

  const nextState: SectorWatchState = { ...state, sectors: nextSectors };
  assertInvariants(nextState);

  return nextState;
}

/**
 * Remove a sector, applying one of three strategies for stocks attached to it.
 *
 * Strategies:
 *   - "delete-empty": only valid when the sector has no stocks. If stocks
 *     exist, returns { ok: false } per INV-6.
 *   - "move": reassigns every stock's sectorId to plan.targetSectorId and
 *     refreshes their updatedAt. The target must exist and must not be the
 *     sector being removed; otherwise returns { ok: false }.
 *   - "cascade": deletes the affected stocks AND removes their ids from
 *     every group's tickerIds (INV-5).
 *
 * On any failure the input state is NOT modified; the caller continues with
 * its existing state.
 *
 * Returns { ok: true, value: nextState } on success. The freshly built state
 * is run through `assertInvariants` to defend against any contract drift.
 */
export function removeSector(
  state: SectorWatchState,
  id: string,
  plan: RemoveSectorPlan,
): Result<SectorWatchState, string> {
  const target = state.sectors.find((s) => s.id === id);
  if (target === undefined) {
    return { ok: false, error: `sector id "${id}" 不存在` };
  }

  const affectedStocks = state.stocks.filter((s) => s.sectorId === id);
  const hasStocks = affectedStocks.length > 0;

  // INV-6: empty-only deletion is rejected when stocks remain attached.
  if (plan.strategy === "delete-empty" && hasStocks) {
    return { ok: false, error: "赛道下有股票,需选择移动或级联删除" };
  }

  let nextStocks: Stock[];
  let nextGroups: Group[];

  if (plan.strategy === "delete-empty") {
    // hasStocks === false here, so stocks/groups stay untouched.
    nextStocks = state.stocks;
    nextGroups = state.groups;
  } else if (plan.strategy === "move") {
    // Validate move target before mutating anything.
    if (plan.targetSectorId === id) {
      return { ok: false, error: "目标赛道不能是自身" };
    }
    if (!state.sectors.some((s) => s.id === plan.targetSectorId)) {
      return { ok: false, error: `目标 sectorId "${plan.targetSectorId}" 不存在` };
    }
    const now = Date.now();
    nextStocks = state.stocks.map((s) =>
      s.sectorId === id ? { ...s, sectorId: plan.targetSectorId, updatedAt: now } : s,
    );
    nextGroups = state.groups;
  } else {
    // cascade: collect ids first, then drop from stocks AND every group.
    const removedIds = new Set(affectedStocks.map((s) => s.id));
    nextStocks = state.stocks.filter((s) => !removedIds.has(s.id));
    nextGroups = state.groups.map((g) =>
      // Avoid allocating a new group object when none of its tickerIds match.
      g.tickerIds.some((tid) => removedIds.has(tid))
        ? { ...g, tickerIds: g.tickerIds.filter((tid) => !removedIds.has(tid)) }
        : g,
    );
  }

  const nextSectors = state.sectors.filter((s) => s.id !== id);
  const nextState: SectorWatchState = {
    ...state,
    sectors: nextSectors,
    stocks: nextStocks,
    groups: nextGroups,
  };
  assertInvariants(nextState);

  return { ok: true, value: nextState };
}

// --- Group CRUD (pure functions) ---
//
// Like the stock and sector primitives above, these are pure: no localStorage
// write, no toast, no useState. The `useSectorWatch` hook (task 1.7) will wrap
// them with state management and persistence.
//
// Builtin "all" semantics (INV-7):
//   - addGroup never produces another group with id === ALL_GROUP_ID; ids are
//     UUIDs and `builtin` is left undefined.
//   - updateGroup and removeGroup against ALL_GROUP_ID are no-ops that return
//     the input state unchanged. The dialog layer hides the corresponding
//     controls; these no-ops are a defense-in-depth fallback.
//
// Group name uniqueness (requirements §Req 8.6):
//   - non-builtin groups must not share the same trimmed name. The `Group_All`
//     (name === "全部") is excluded from collision checks.

const GROUP_NAME_MAX_LENGTH = 64;

/**
 * Validate a raw group name and return the trimmed canonical form.
 * Throws Error when the name is empty (after trim) or exceeds the length cap.
 */
function normalizeGroupName(rawName: string): string {
  const trimmed = rawName.trim();
  if (trimmed.length === 0) {
    throw new Error("分组名不能为空");
  }
  if (trimmed.length > GROUP_NAME_MAX_LENGTH) {
    throw new Error(`分组名长度不能超过 ${GROUP_NAME_MAX_LENGTH} 个字符`);
  }
  return trimmed;
}

/**
 * Append a new group to the pool.
 *
 * Validations (in order):
 *   1. name is trimmed and length-checked (≤ 64). Empty / overlong names throw.
 *   2. name must not collide with any existing non-builtin group's trimmed
 *      name (case-sensitive comparison, matching the form-layer expectation).
 *      The builtin "all" group (`builtin === true`) is excluded from this
 *      check so users can freely name groups regardless of "全部".
 *
 * On success: returns a fresh state with the new group appended, plus the new
 * group entity. The input state is NOT mutated. `id` is a fresh UUID and
 * `builtin` is left undefined (user-created groups are never builtin).
 *
 * Note on `tickerIds`: the form payload is taken verbatim. INV-3 self-heals at
 * the derived render layer, so write paths do not eagerly clean up dangling
 * ids — keeping this function pure and predictable.
 */
export function addGroup(
  state: SectorWatchState,
  input: GroupFormValues,
): { state: SectorWatchState; group: Group } {
  const trimmedName = normalizeGroupName(input.name);

  // Name collision check across non-builtin groups (requirements §Req 8.6).
  const collision = state.groups.some((g) => g.builtin !== true && g.name.trim() === trimmedName);
  if (collision) {
    throw new Error(`分组名 "${trimmedName}" 已存在`);
  }

  const newGroup: Group = {
    id: crypto.randomUUID(),
    name: trimmedName,
    tickerIds: [...input.tickerIds],
  };

  const nextState: SectorWatchState = {
    ...state,
    groups: [...state.groups, newGroup],
  };
  assertInvariants(nextState);

  return { state: nextState, group: newGroup };
}

/**
 * Update a group's `name` and/or `tickerIds`.
 *
 * Behavior:
 *   - INV-7: when `id === ALL_GROUP_ID`, this is a no-op that returns the
 *     input state unchanged. The builtin "全部" group is immutable.
 *   - When `id` does not match any group, the input state is returned
 *     unchanged (idempotent no-op), mirroring updateSector / removeStock.
 *   - When `patch.name` is provided, it is trimmed and length-checked
 *     (≤ 64). Validation failure throws an Error. The trimmed name must not
 *     collide with any OTHER non-builtin group (the entry being updated is
 *     excluded from the check so resubmitting the same name is a no-op pass).
 *   - When `patch.tickerIds` is provided, it replaces the existing array
 *     verbatim (a fresh copy is stored). Dangling ids are not cleaned here
 *     per INV-3.
 */
export function updateGroup(
  state: SectorWatchState,
  id: string,
  patch: Partial<GroupFormValues>,
): SectorWatchState {
  // INV-7: builtin "all" is immutable.
  if (id === ALL_GROUP_ID) {
    return state;
  }

  const existingIndex = state.groups.findIndex((g) => g.id === id);
  if (existingIndex === -1) {
    return state;
  }
  const existing = state.groups[existingIndex];

  let nextName = existing.name;
  if (patch.name !== undefined) {
    const trimmedName = normalizeGroupName(patch.name);
    const collision = state.groups.some(
      (g, i) => i !== existingIndex && g.builtin !== true && g.name.trim() === trimmedName,
    );
    if (collision) {
      throw new Error(`分组名 "${trimmedName}" 已存在`);
    }
    nextName = trimmedName;
  }

  const nextTickerIds = patch.tickerIds !== undefined ? [...patch.tickerIds] : existing.tickerIds;

  // Skip allocation when nothing actually changes.
  if (nextName === existing.name && nextTickerIds === existing.tickerIds) {
    return state;
  }

  const updated: Group = {
    ...existing,
    name: nextName,
    tickerIds: nextTickerIds,
  };
  const nextGroups = state.groups.map((g, i) => (i === existingIndex ? updated : g));
  const nextState: SectorWatchState = { ...state, groups: nextGroups };
  assertInvariants(nextState);

  return nextState;
}

/**
 * Remove a group from the pool.
 *
 * Behavior:
 *   - INV-7: when `id === ALL_GROUP_ID`, this is a no-op that returns the
 *     input state unchanged. The builtin "全部" group cannot be deleted.
 *   - When `id` does not match any group, the input state is returned
 *     unchanged (idempotent no-op).
 *   - Otherwise the group is filtered out. If `state.activeGroupId === id`,
 *     the surviving state's `activeGroupId` becomes a dangling reference,
 *     which `assertInvariants` self-heals to ALL_GROUP_ID via INV-4.
 */
export function removeGroup(state: SectorWatchState, id: string): SectorWatchState {
  // INV-7: builtin "all" is immutable.
  if (id === ALL_GROUP_ID) {
    return state;
  }

  if (!state.groups.some((g) => g.id === id)) {
    return state;
  }

  const nextGroups = state.groups.filter((g) => g.id !== id);
  // activeGroupId may now dangle; assertInvariants will heal it (INV-4).
  const nextState: SectorWatchState = { ...state, groups: nextGroups };
  assertInvariants(nextState);

  return nextState;
}

/**
 * Switch the currently active group.
 *
 * Behavior:
 *   - Returns a fresh state with `activeGroupId = id`.
 *   - `assertInvariants` then runs INV-4 self-heal: if the supplied `id` does
 *     not reference any existing group, the field is reset to ALL_GROUP_ID
 *     in place. This is the only path where `assertInvariants` is allowed
 *     to mutate state, and the mutation happens on `nextState` (not the
 *     caller's input).
 *
 * Skips allocation entirely when `id` already equals the current
 * `activeGroupId` (and is valid), to keep diffs minimal.
 */
export function setActiveGroup(state: SectorWatchState, id: string): SectorWatchState {
  if (state.activeGroupId === id && state.groups.some((g) => g.id === id)) {
    return state;
  }

  const nextState: SectorWatchState = { ...state, activeGroupId: id };
  // INV-4 self-heal: if `id` is dangling, this resets nextState.activeGroupId
  // to ALL_GROUP_ID in place.
  assertInvariants(nextState);

  return nextState;
}

// --- React hook ---
//
// `useSectorWatch` is the single React entry point for the sector-watch
// feature. It is intentionally called once at the top of `<SectorWatchView>`
// and threads its `state` + setters down through props (mirrors the existing
// `useFinance` pattern in finance-store.ts).
//
// Persistence model:
//   - Initial render returns a stable SSR-safe placeholder state so that
//     hydration matches between server and client (requirements §Req 10.1,
//     §Req 10.3).
//   - On mount, `useEffect` runs `load()` once and flips `ready` to true.
//     Until then, `<SectorWatchView>` is expected to render `null`.
//   - Each setter is wrapped with `useCallback` and follows the pattern
//       (args) => { const next = pure(state, args); setState(next); save(next) }
//     The pure CRUD functions (above) are side-effect free; this layer is the
//     ONLY place that touches localStorage at runtime. Save errors (quota,
//     etc.) are toasted by `save()` itself, so the hook does not double-toast.
//
// Result unwrapping:
//   - `addStock` / `updateStock`: pure returns Result<{state, stock}, string>;
//     hook unwraps to Result<Stock, string> for callers.
//   - `removeSector`: pure returns Result<SectorWatchState, string>;
//     hook unwraps to Result<void, string>.
//   - Other setters either return void or the freshly created entity.
//
// Validation-throwing setters (addSector / updateSector / addGroup /
// updateGroup): per design, the dialog form layer pre-validates before
// invoking the setter. Errors thrown by the pure functions therefore bubble
// up unchanged — wrapping them in try/catch here would only mask programmer
// bugs.

import { useCallback, useEffect, useState } from "react";

/**
 * SSR-safe placeholder state used as `useState` initial value. Matches the
 * shape the hydrated client will eventually produce (one builtin "all"
 * group, activeGroupId === "all"), so the first paint is identical on
 * server and client.
 */
const INITIAL_STATE: SectorWatchState = {
  sectors: [],
  stocks: [],
  groups: [{ id: ALL_GROUP_ID, name: "全部", tickerIds: [], builtin: true }],
  activeGroupId: ALL_GROUP_ID,
};

/**
 * Public return type of `useSectorWatch`. See design §Components and
 * Interfaces / Component 8 for the formal contract.
 */
export interface UseSectorWatchReturn {
  state: SectorWatchState;
  ready: boolean;
  // Stocks
  addStock: (input: StockFormValues) => Result<Stock, string>;
  updateStock: (id: string, patch: Partial<StockFormValues>) => Result<Stock, string>;
  removeStock: (id: string) => void;
  reorderStocks: (sectorId: string, orderedStockIds: string[]) => void;
  // Sectors
  addSector: (name: string) => Sector;
  updateSector: (id: string, patch: Partial<Pick<Sector, "name" | "order">>) => void;
  moveSector: (id: string, dir: "up" | "down") => void;
  removeSector: (id: string, plan: RemoveSectorPlan) => Result<void, string>;
  reorderSectors: (orderedSectorIds: string[]) => void;
  // Groups
  addGroup: (input: GroupFormValues) => Group;
  updateGroup: (id: string, patch: Partial<GroupFormValues>) => void;
  removeGroup: (id: string) => void;
  setActiveGroup: (groupId: string) => void;
}

export function useSectorWatch(): UseSectorWatchReturn {
  const [state, setState] = useState<SectorWatchState>(INITIAL_STATE);
  const [ready, setReady] = useState(false);

  // One-shot mount load. Subsequent persistence happens inside each setter.
  useEffect(() => {
    setState(load());
    setReady(true);
  }, []);

  // --- Stocks ---

  const handleAddStock = useCallback(
    (input: StockFormValues): Result<Stock, string> => {
      const result = addStock(state, input);
      if (!result.ok) return result;
      setState(result.value.state);
      save(result.value.state);
      return { ok: true, value: result.value.stock };
    },
    [state],
  );

  const handleUpdateStock = useCallback(
    (id: string, patch: Partial<StockFormValues>): Result<Stock, string> => {
      const result = updateStock(state, id, patch);
      if (!result.ok) return result;
      setState(result.value.state);
      save(result.value.state);
      return { ok: true, value: result.value.stock };
    },
    [state],
  );

  const handleRemoveStock = useCallback(
    (id: string): void => {
      const next = removeStock(state, id);
      // removeStock is idempotent: when id is missing it returns the input
      // reference unchanged. Skip persistence to avoid spurious writes.
      if (next === state) return;
      setState(next);
      save(next);
    },
    [state],
  );

  const handleReorderStocks = useCallback(
    (sectorId: string, orderedStockIds: string[]): void => {
      const next = reorderStocksInSector(state, sectorId, orderedStockIds);
      if (next === state) return;
      setState(next);
      save(next);
    },
    [state],
  );

  // --- Sectors ---

  const handleAddSector = useCallback(
    (name: string): Sector => {
      const { state: next, sector } = addSector(state, name);
      setState(next);
      save(next);
      return sector;
    },
    [state],
  );

  const handleUpdateSector = useCallback(
    (id: string, patch: Partial<Pick<Sector, "name" | "order">>): void => {
      const next = updateSector(state, id, patch);
      if (next === state) return;
      setState(next);
      save(next);
    },
    [state],
  );

  const handleMoveSector = useCallback(
    (id: string, dir: "up" | "down"): void => {
      const next = moveSector(state, id, dir);
      if (next === state) return;
      setState(next);
      save(next);
    },
    [state],
  );

  const handleReorderSectors = useCallback(
    (orderedSectorIds: string[]): void => {
      const next = reorderSectors(state, orderedSectorIds);
      if (next === state) return;
      setState(next);
      save(next);
    },
    [state],
  );

  const handleRemoveSector = useCallback(
    (id: string, plan: RemoveSectorPlan): Result<void, string> => {
      const result = removeSector(state, id, plan);
      if (!result.ok) return result;
      setState(result.value);
      save(result.value);
      return { ok: true, value: undefined };
    },
    [state],
  );

  // --- Groups ---

  const handleAddGroup = useCallback(
    (input: GroupFormValues): Group => {
      const { state: next, group } = addGroup(state, input);
      setState(next);
      save(next);
      return group;
    },
    [state],
  );

  const handleUpdateGroup = useCallback(
    (id: string, patch: Partial<GroupFormValues>): void => {
      const next = updateGroup(state, id, patch);
      if (next === state) return;
      setState(next);
      save(next);
    },
    [state],
  );

  const handleRemoveGroup = useCallback(
    (id: string): void => {
      const next = removeGroup(state, id);
      if (next === state) return;
      setState(next);
      save(next);
    },
    [state],
  );

  const handleSetActiveGroup = useCallback(
    (groupId: string): void => {
      const next = setActiveGroup(state, groupId);
      if (next === state) return;
      setState(next);
      save(next);
    },
    [state],
  );

  return {
    state,
    ready,
    addStock: handleAddStock,
    updateStock: handleUpdateStock,
    removeStock: handleRemoveStock,
    reorderStocks: handleReorderStocks,
    addSector: handleAddSector,
    updateSector: handleUpdateSector,
    moveSector: handleMoveSector,
    reorderSectors: handleReorderSectors,
    removeSector: handleRemoveSector,
    addGroup: handleAddGroup,
    updateGroup: handleUpdateGroup,
    removeGroup: handleRemoveGroup,
    setActiveGroup: handleSetActiveGroup,
  };
}

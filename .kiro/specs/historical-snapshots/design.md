# Design Document: 历史快照 + 净资产趋势（historical-snapshots）

## 1. 概述与目标

把 My Money Hub 从「静态资产照片」升级为「有时间轴的财富追踪器」。在保持零后端、纯 localStorage、不破坏现有数据契约的前提下，引入每日快照、净资产趋势、分类 sparkline、变化标签与快照对比能力。

**目标**

- 用户每天打开时自动沉淀一条「今日快照」；修改余额后 2 秒内覆盖当日快照
- 首屏在净资产卡片呈现近 30 天 sparkline 与「本月 / 今年」双口径变化标签
- 二级页 `/history` 提供趋势折线图（7 个指标 × 5 个时间范围）与任意两天 diff 对比
- 已删除的 item 在历史 diff 中依然可追溯（冗余存 name / category / parentId）

**非目标（Non-Goals / YAGNI）**

本次明确**不做**下列事项，避免范围膨胀：

1. 不引入任何后端或云同步能力
2. 不引入 vitest 或其他测试框架（用 when-then 验收标准作为实现 checklist）
3. 不在 `CategorySection` 行级别加 sparkline（仅首屏 5 张汇总卡 + 趋势页）
4. 不做 Y 轴自适应单位（万 / 亿）、不做 tooltip / 缩放
5. 不做快照清理 / 压缩 / 归档策略
6. 不做错误 toast（失败时静默降级到空态）
7. 不做手动触发快照按钮（仅自动）
8. 不引入 recharts 之外的新图表库；Sparkline 用纯 SVG 手写
9. 不改动 4 大固定分类结构
10. 不做分类占比 / 目标配置（留给下一个 spec：资产配置分析）

---

## 2. 架构

### 2.1 组件与数据流

```mermaid
graph TD
    LS_Items[localStorage<br/>finance-dashboard-items-v2]
    LS_Rates[localStorage<br/>finance-dashboard-rates-v1]
    LS_Snaps[localStorage<br/>finance-dashboard-snapshots-v1<br/>NEW]

    FinanceStore[useFinance hook<br/>existing, unchanged]
    SnapStore[useSnapshots hook<br/>NEW]

    PureFn[Pure functions<br/>buildSnapshot / calcDelta<br/>diffSnapshots / extractSeries]

    IndexPage[routes/index.tsx]
    HistoryPage[routes/history.tsx<br/>NEW]

    SummaryCards[SummaryCards<br/>MODIFIED +sparkline +delta]
    Sparkline[Sparkline<br/>NEW, SVG]
    TrendChart[TrendChart<br/>NEW, recharts]
    ComparisonPanel[ComparisonPanel<br/>NEW]
    DiffSummary[DiffSummary<br/>NEW]
    DiffItems[DiffItems<br/>NEW]

    LS_Items --> FinanceStore
    LS_Rates --> FinanceStore
    LS_Snaps --> SnapStore

    FinanceStore --> IndexPage
    FinanceStore --> HistoryPage
    SnapStore --> IndexPage
    SnapStore --> HistoryPage

    SnapStore -.uses.-> PureFn

    IndexPage --> SummaryCards
    SummaryCards --> Sparkline
    HistoryPage --> TrendChart
    HistoryPage --> ComparisonPanel
    ComparisonPanel --> DiffSummary
    ComparisonPanel --> DiffItems
```

### 2.2 每日快照生成时序

```mermaid
sequenceDiagram
    actor User
    participant Index as routes/index.tsx
    participant UseFinance as useFinance
    participant UseSnaps as useSnapshots
    participant Pure as buildSnapshot
    participant LS as localStorage<br/>snapshots-v1

    User->>Index: 打开页面
    Index->>UseFinance: mount, ready=false
    UseFinance->>UseFinance: load items + rates
    UseFinance-->>Index: ready=true, items, rates
    Index->>UseSnaps: mount with items, rates, ready=true
    UseSnaps->>LS: read snapshots-v1
    LS-->>UseSnaps: DailySnapshot[]
    UseSnaps->>UseSnaps: effect: schedule debounce 2s

    Note over UseSnaps: 2 秒内无新变更

    UseSnaps->>Pure: buildSnapshot(items, rates, now)
    Pure-->>UseSnaps: DailySnapshot (today)
    UseSnaps->>UseSnaps: if last.date === today → replace<br/>else → append
    UseSnaps->>LS: write snapshots-v1

    User->>Index: 修改余额
    Index->>UseFinance: update(id, patch)
    UseFinance-->>Index: new items
    Index->>UseSnaps: props.items changed
    UseSnaps->>UseSnaps: cancel prev timer,<br/>schedule new 2s timer
    Note over UseSnaps: 再次 debounce
    UseSnaps->>Pure: buildSnapshot(...)
    UseSnaps->>LS: overwrite today's snapshot
```

### 2.3 快照对比（diff）流程

```mermaid
sequenceDiagram
    actor User
    participant History as routes/history.tsx
    participant Panel as ComparisonPanel
    participant UseSnaps as useSnapshots
    participant Diff as diffSnapshots
    participant Summary as DiffSummary
    participant Items as DiffItems

    User->>Panel: 选择 dateA, dateB
    Panel->>UseSnaps: diff(dateA, dateB)
    UseSnaps->>UseSnaps: find snapshots by date
    UseSnaps->>Diff: diffSnapshots(snapA, snapB)
    Diff->>Diff: pair items by id
    Diff-->>UseSnaps: SnapshotDiff
    UseSnaps-->>Panel: SnapshotDiff
    Panel->>Summary: render summaryDelta
    Panel->>Items: render itemChanges<br/>(grouped by kind)
```

---

## 3. 数据模型

### 3.1 TypeScript 类型（新增于 `src/lib/finance-store.ts` 末尾）

```ts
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
```

### 3.2 Storage

| key                              | 状态     | 内容                              |
| -------------------------------- | -------- | --------------------------------- |
| `finance-dashboard-items-v2`     | **不动** | 现有 Item[]                       |
| `finance-dashboard-rates-v1`     | **不动** | 现有 ExchangeRates                |
| `finance-dashboard-snapshots-v1` | **新增** | `DailySnapshot[]`，按 `date` 升序 |

**迁移负担**：零。新 key 独立于现有 key；首次读取若不存在则视作空数组，不触发任何迁移。

**SSR 处理**：所有 localStorage 访问均包 `typeof window === "undefined"` 守卫（与现有 `loadRates`、`load` 保持一致）。SSR 阶段 `useSnapshots` 返回 `snapshots: []`、`latest: null`，不抛错。

**容量估算**（决策记录的依据）：

- 单 snapshot ≈ 200 bytes/item × 50 items + 0.2 KB summary ≈ 10 KB
- 每日一条 × 3 年 ≈ 1000 条 × 10 KB ≈ 10 MB（localStorage 单 origin 限额通常 5-10 MB）
- 1 年内不会触及上限；超过再做归档。本 spec 不实现清理策略（YAGNI）

### 3.3 今日日期的定义

```ts
// Local timezone; YYYY-MM-DD
function toDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
```

用本地时区而非 UTC，避免「凌晨 0-8 点打开被记成昨天」的感知错乱。

---

## 4. 纯函数层（export from `finance-store.ts`）

所有函数均无副作用、可独立测试；接受可选 `now?: Date` 参数用于时间注入。

### 4.1 `buildSnapshot`

```ts
export function buildSnapshot(items: Item[], rates: ExchangeRates, now?: Date): DailySnapshot;
```

**Preconditions**:

- `items` 与 `rates` 结构合法（不校验，遵循现有函数惯例）
- `now` 未传时使用 `new Date()`

**Postconditions**:

- `result.date === toDateString(now ?? new Date())`
- `result.capturedAt === (now ?? new Date()).getTime()`
- `result.summary` 等于 `summarize(items, rates)`
- `result.items.length === items.length`（1:1，包含所有 item 含子项）
- 每个 `SnapshotItem.cnyAmount = toCNY(item.amount, item.currency, rates)`（**仅自身**，不累加子项；子项独立作为一条记录保存）
- `result.items` 中 `name / category / parentId` 与当时的 Item 完全一致

**关键实现细节**：

- 与 `calcItemTotal` 不同，**不做子项累加**。这样后续 diff 才能按 item 粒度精准比较；重建聚合时在查询侧做。

### 4.2 `calcDelta`

```ts
export function calcDelta(
  snapshots: DailySnapshot[],
  key: SummaryKey,
  cutoff: "month" | "year",
  now?: Date,
): Delta | null;
```

**语义**：计算指定指标从「本月 1 号」或「今年 1 月 1 号」到最新快照的变化。

**Preconditions**:

- `snapshots` 按 `date` 升序（若乱序结果未定义；调用方保证）

**Postconditions**:

- 返回 `null` 当且仅当以下任一成立：
  - `snapshots.length === 0`
  - `snapshots.length === 1` 且该快照不早于 cutoff 基准日
  - 没有任何快照的 `date >= 基准日 0 点` 且 latest 与 baseline 是同一条
- 基准日定义：
  - `cutoff === "month"` → 当月 1 号（如 2025-03-01）
  - `cutoff === "year"` → 当年 1 月 1 号（如 2025-01-01）
- 基准快照选择：
  - 优先选 `date === 基准日` 的快照
  - 否则取「最后一条 `date < 基准日`」的快照（即基准日之前最近的一条）作为降级
  - 若连降级也找不到（即所有快照都在基准日之后），回落到最早的那条快照
- latest = `snapshots[snapshots.length - 1]`
- `absolute = latest.summary[key] - baseline.summary[key]`
- `percent = baseline.summary[key] === 0 ? 0 : absolute / Math.abs(baseline.summary[key])`
- `baselineDate = baseline.date`
- latest === baseline → 返回 `null`

### 4.3 `diffSnapshots`

```ts
export function diffSnapshots(a: DailySnapshot, b: DailySnapshot): SnapshotDiff;
```

**Preconditions**:

- `a` 与 `b` 都是合法 snapshot；通常 `a.date <= b.date`（但函数不强制）

**Postconditions**:

- `summaryDelta[k] === b.summary[k] - a.summary[k]` for all k ∈ SummaryKey
- 对 items 按 `id` 配对：
  - `id` 在 a 有 / b 无 → `kind: "removed"`，`before = a.cnyAmount`，`after = 0`，`delta = -before`
  - `id` 在 a 无 / b 有 → `kind: "added"`，`before = 0`，`after = b.cnyAmount`，`delta = after`
  - 两侧都有 + `cnyAmount` 不等 → `kind: "changed"`，`delta = after - before`
  - 两侧都有 + `cnyAmount` 相等 → `kind: "unchanged"`
- `name / category` 取 b 为主（b 无则取 a），以反映「最近的名字」；已删除项目使用 a 的元数据

### 4.4 `extractSeries`

```ts
export function extractSeries(
  snapshots: DailySnapshot[],
  key: SummaryKey,
  range: "7d" | "30d" | "90d" | "1y" | "all",
  now?: Date,
): Point[];
```

**Postconditions**:

- 返回按 date 升序的 `{ date, value }[]`
- `range` 过滤：只保留 `date >= now - windowDays` 的点（`all` 不过滤）
  - `7d / 30d / 90d / 1y` 分别对应 7 / 30 / 90 / 365 天
- `value = snapshot.summary[key]`
- 空数组当 snapshots 为空或窗口内无数据

---

## 5. Hook 层：`useSnapshots`

### 5.1 签名

```ts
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
};
```

### 5.2 行为契约

**Mount**（`useEffect(() => {...}, [])`）：

- 读 `finance-dashboard-snapshots-v1`；JSON.parse 失败 → 使用空数组（静默降级）
- SSR 时 (`typeof window === "undefined"`) → 保持空数组不抛错

**生成/覆盖快照的副作用**（`useEffect(() => {...}, [items, rates, ready])`）：

- `ready === false` → 直接 return（避免 mount 时用默认数据覆盖真实快照）
- `items.length === 0` → 直接 return（避免首次访问清空状态下生成空快照）
- 启动 `setTimeout(fn, 2000)`；清理函数 `clearTimeout`
- 2 秒后执行：
  1. `snap = buildSnapshot(items, rates)`
  2. 若 `snapshots.at(-1)?.date === snap.date` → 替换最后一条
  3. 否则 → append 到末尾
  4. 持久化到 localStorage
  5. setState

**Query selectors**（全部用 `useMemo` 派生）：

- `latest`：`snapshots.at(-1) ?? null`
- `sparklineFor(key)`：取近 30 天序列，返回 `number[]`；等价于 `extractSeries(snapshots, key, "30d").map(p => p.value)`
- `deltaSince(cutoff)`：`calcDelta(snapshots, "net", cutoff)`（MVP 只支持 net；签名保留 key 以便 future-extend，但本期固定 net）
  - **修订**：为避免未来扩展时改签名，直接支持 `(cutoff: "month" | "year") => Delta | null`，内部固定使用 `"net"`。首屏当前只展示净资产变化，分指标变化标签是 Non-Goal。
- `seriesFor(key, range)`：`extractSeries(snapshots, key, range)`
- `diff(dateA, dateB)`：
  - 查找 `a = snapshots.find(s => s.date === dateA)`，同理 b
  - 任一为空 → 返回 null
  - `dateA === dateB` → 返回 null
  - 否则 `diffSnapshots(a, b)`

**`clearAll`**：清空状态与 localStorage 对应 key；为 `/history` 页面"重置历史"入口预留（**本期 UI 不暴露按钮**，仅作为调试/回滚手段；YAGNI 允许保留，因为实现成本≈零）。

### 5.3 重要不变量

- `useSnapshots` **不**调用 `useFinance`；由调用方把 `items / rates / ready` 传入，保持单向数据流与可测试性
- 对同一天的多次修改始终**覆盖**而非追加，保证 `snapshots` 中 `date` 唯一
- 所有时间戳用本地时区派生 `date`

---

## 6. 首屏 UI 改动

### 6.1 `src/routes/index.tsx`

在 `Index` 组件中：

```tsx
const { items, rates, ready, ... } = useFinance();
const snaps = useSnapshots(items, rates, ready);
const s = summarize(items, rates);
```

Header 右侧按钮顺序（从左到右）：

1. `ExchangeRateSettings`（现有）
2. `ExportMenu`（现有）
3. **新增：`<Link to="/history">` 「历史」按钮**

```tsx
<Link to="/history">
  <Button variant="ghost" size="sm">
    <History className="w-4 h-4" /> 历史
  </Button>
</Link>
```

传给 `SummaryCards` 的新 props：

```tsx
<SummaryCards
  cash={s.cash}
  usable={s.usable}
  broad={s.broad}
  liability={s.liability}
  net={s.net}
  netSparkline={snaps.sparklineFor("net")}
  cashSparkline={snaps.sparklineFor("cash")}
  usableSparkline={snaps.sparklineFor("usable")}
  broadSparkline={snaps.sparklineFor("broad")}
  liabilitySparkline={snaps.sparklineFor("liability")}
  monthDelta={snaps.deltaSince("month")}
  yearDelta={snaps.deltaSince("year")}
/>
```

### 6.2 `src/components/finance/SummaryCards.tsx`

**新增 Props**：

```ts
interface Props {
  cash: number;
  usable: number;
  broad: number;
  liability: number;
  net: number;
  netSparkline?: number[];
  cashSparkline?: number[];
  usableSparkline?: number[];
  broadSparkline?: number[];
  liabilitySparkline?: number[];
  monthDelta?: Delta | null;
  yearDelta?: Delta | null;
}
```

全部为可选，空时小卡片与当前行为一致（向后兼容）。

**视觉规格**：

| 元素                 | 位置                                         | 尺寸           | 视觉处理                                                                                                       |
| -------------------- | -------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------- |
| 净资产大卡 sparkline | 绝对定位 `top-4 right-4`（不遮数字）         | `w-32 h-16`    | `opacity-50`，`color: currentColor`（跟随净资产卡字色）                                                        |
| 变化标签             | `formatMoney(net)` 下方、"广义-负债"提示上方 | `text-sm` 单行 | 格式：`本月 +¥23,456 (+1.9%) · 今年 +¥180,000 (+17%)`；正数用 `var(--cat-cash)`，负数用 `var(--cat-liability)` |
| 5 个小卡 sparkline   | 每卡右下角绝对定位 `bottom-3 right-3`        | `w-16 h-8`     | `opacity-60`，`color: tone`（跟随该卡的 tone，如 `var(--cat-cash)`）                                           |

**空态**（`sparkline.length < 2`）：不渲染 sparkline 组件；变化标签显示 `积累 N 天后可见`（N = `2 - snapshots.length`，最小为 1）。没有 delta 时直接不渲染标签行（不占位），避免"—"空字符引起视觉噪声。

**变化标签辅助函数**：

```ts
function formatDelta(d: Delta | null): string {
  if (!d) return "";
  const sign = d.absolute >= 0 ? "+" : "−";
  const abs = Math.abs(d.absolute);
  const pctSign = d.percent >= 0 ? "+" : "−";
  const pct = Math.abs(d.percent * 100).toFixed(1);
  return `${sign}${formatMoney(abs)} (${pctSign}${pct}%)`;
}
```

### 6.3 `src/components/finance/Sparkline.tsx`（新组件）

```tsx
interface SparklineProps {
  data: number[];
  width?: number; // default 128
  height?: number; // default 64
  color?: string; // default "currentColor"
  strokeWidth?: number; // default 1.5
  className?: string;
}

export function Sparkline({
  data,
  width = 128,
  height = 64,
  color = "currentColor",
  strokeWidth = 1.5,
  className,
}: SparklineProps): JSX.Element | null;
```

**实现要点**：

- `data.length < 2` → 返回 `null`（父组件也会守卫，但组件内兜底）
- 归一化：`min, max = data 的最值`；若 `min === max`，全部映射为中线 `y = height / 2`
- x 步长 = `width / (data.length - 1)`
- y = `height - ((v - min) / (max - min)) * height`（纵向翻转：数值越大越靠上）
- 生成 `d = "M x0 y0 L x1 y1 ..."` 赋给 `<path>`
- 纯 SVG，**不用 recharts**（YAGNI：没有坐标轴 / tooltip / 交互需求）
- 无障碍：`<svg aria-hidden="true" focusable="false">`，纯装饰性

---

## 7. 二级页 `/history`

### 7.1 路由

`src/routes/history.tsx`：

```tsx
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/history")({
  component: HistoryPage,
  head: () => ({
    meta: [
      { title: "历史趋势 · 资金看板" },
      { name: "description", content: "查看净资产趋势、快照对比" },
    ],
  }),
});
```

`routeTree.gen.ts` 由 TanStack Router 自动更新，**不手动编辑**。

### 7.2 布局

```
┌────────────────────────────────────────────┐
│ Header: 返回 / 标题「历史趋势」           │
├────────────────────────────────────────────┤
│ <TrendChart />                              │
│   指标下拉 | 7D 30D 90D 1Y 全部            │
│   ╭──────────────────────────────────────╮ │
│   │   recharts LineChart                 │ │
│   ╰──────────────────────────────────────╯ │
├────────────────────────────────────────────┤
│ <ComparisonPanel />                         │
│   日期A [下拉] ←→ 日期B [下拉]             │
│   <DiffSummary />  (7 个指标 delta)         │
│   <DiffItems />    (分组: 新增/变化/删除)   │
└────────────────────────────────────────────┘
```

### 7.3 组件拆分

#### `HistoryPage`（route component）

- 调 `useFinance()` 获取 `items / rates / ready`
- 调 `useSnapshots(items, rates, ready)`
- Header 左侧「← 返回」用 `<Link to="/">`
- 将 `snaps` 作为 prop 向下传递（或各子组件直接调用 hook，择一；推荐前者以保持数据流集中）

#### `TrendChart`

```ts
interface TrendChartProps {
  snapshots: DailySnapshot[];
  seriesFor: (key: SummaryKey, range: TimeRange) => Point[];
}
type TimeRange = "7d" | "30d" | "90d" | "1y" | "all";
```

- 指标下拉：`净资产 / 现金 / 投资 / 冻结 / 负债 / 可动用 / 广义` → 对应 7 个 SummaryKey
- 时间范围按钮组（shadcn `ToggleGroup` 或手写 Button 组）
- 使用 recharts `<LineChart>` + `<XAxis dataKey="date" />` + `<YAxis tickFormatter={formatMoney}/>` + `<Line dataKey="value" stroke={var(--cat-*)}/>`
- 线条颜色跟随所选指标（net 用 `var(--cat-net)`，cash 用 `var(--cat-cash)` 等）
- **空态**：`snapshots.length < 2` → 显示文案 `数据至少需要 2 天才能绘制趋势，明天再来吧`

#### `ComparisonPanel`

```ts
interface ComparisonPanelProps {
  snapshots: DailySnapshot[];
  diff: (dateA: string, dateB: string) => SnapshotDiff | null;
}
```

- 两个日期下拉：选项来源 = `snapshots.map(s => s.date)` 倒序
- 默认：
  - `dateA` = 「本月 1 号或之后最接近的 snapshot.date」；没有则 `snapshots[0].date`
  - `dateB` = `latest.date`
- 如果 `dateA === dateB` → 禁用对比，显示提示 `请选择两个不同的日期`
- 调 `diff(dateA, dateB)` → 将结果传给 `DiffSummary` 和 `DiffItems`

#### `DiffSummary`

```ts
interface DiffSummaryProps {
  summaryDelta: Record<SummaryKey, number>;
}
```

- 渲染 7 个小 badge：`净资产 +¥12,345`
- 正数用 `var(--cat-cash)` 底色（10% 透明度），负数用 `var(--cat-liability)`；零值用 muted
- 单行或 flex-wrap 网格

#### `DiffItems`

```ts
interface DiffItemsProps {
  itemChanges: ItemChange[];
}
```

- 按 kind 分 3 组：
  - 新增（`kind === "added"`）：默认**展开**
  - 变化（`kind === "changed"`）：默认**展开**
  - 已删除（`kind === "removed"`）：默认**折叠**（决策 #4），使用 shadcn `<Collapsible>`
  - `kind === "unchanged"` **不渲染**（减少噪音）
- 每组内按 `|delta|` 降序排列
- 每行展示：
  - 左：`{category dot} {name}` （category dot = 1.5×1.5 圆点 + 分类 tone 颜色）
  - 右：`{formatMoney(before)} → {formatMoney(after)}` + `{formatMoney(delta, 带正负号)}`
- 颜色：
  - `delta > 0` → `var(--cat-cash)`
  - `delta < 0` → `var(--cat-liability)`

### 7.4 空态

| 条件                     | 文案                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------ |
| `snapshots.length === 0` | 页面统一显示「还没有历史数据，明天打开就会看到第一条快照」，不渲染 TrendChart 与 ComparisonPanel |
| `snapshots.length === 1` | TrendChart 显示空态；ComparisonPanel 允许展示但禁用对比（只有一个日期选项）                      |

---

## 8. 空态与错误处理

| 场景                                        | 处理方式                                                                                                                  |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| SSR 阶段（`typeof window === "undefined"`） | `useSnapshots` 返回 `snapshots: []`、所有 selector 返回空值；`Sparkline` 收到 `data.length < 2` 返回 null；变化标签不渲染 |
| localStorage JSON.parse 失败                | 静默降级为空数组（不 toast、不 throw，沿用 `finance-store` 现有风格）                                                     |
| localStorage quota exceeded（写入时 throw） | try/catch 吞掉；console.warn；本期不做 UI 提示（YAGNI）                                                                   |
| `items.length === 0`（空档户）              | 不生成快照；首屏所有 sparkline 不渲染；变化标签不渲染                                                                     |
| `snapshots.length < 2`（首次使用）          | Sparkline 不渲染；变化标签显示「积累中」；TrendChart 显示空态                                                             |
| 某 item 被删除                              | 历史 snapshot 仍保留该 SnapshotItem；diff 视图归入「已删除」组（默认折叠）                                                |
| 基准日无快照（月中安装）                    | `calcDelta` 使用降级策略：取 <基准日 的最近一条；仍无则取最早一条；若仍等于 latest 返回 null                              |
| `dateA === dateB` in diff                   | `useSnapshots.diff` 返回 null；`ComparisonPanel` 禁用对比按钮并提示                                                       |

---

## 9. 测试策略

项目目前**无测试框架**（`package.json` 未装 vitest）。本次**不引入**测试框架（Non-Goal #2），改用 when-then 验收标准作为实现与验证时的人工 checklist。

若未来引入 vitest，以下 7 条应直接转为单元测试（已按「纯函数 + 注入 now」设计，易于改造）。

### 9.1 When-Then 验收标准

| #   | When                                                               | Then                                                                                                 |
| --- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| 1   | 首次访问（`snapshots` 为空）且 `items.length > 0`，debounce 2 秒后 | `snapshots.length === 1`，且 `snapshots[0].date` 为今天本地日期                                      |
| 2   | 同一天再次打开 app，无任何修改                                     | `snapshots.length` 保持 1（不追加；效应触发时替换今日快照为相同内容，数量不变）                      |
| 3   | 修改某 item 的 amount，等待 2 秒                                   | 今日 snapshot 被覆盖；`snapshot.summary.net` 反映新 items 对应的 net                                 |
| 4   | 删除一个 item 后进入 `/history` → 选择「删除前」vs「删除后」       | diff 的 `itemChanges` 中该 item `kind === "removed"`，name 可见，默认在「已删除」折叠组内            |
| 5   | `snapshots.length === 1` 且基准日（本月 1 号）≥ 该快照日期         | `deltaSince("month")` 返回 `null`；首屏变化标签显示「积累中」而非 NaN                                |
| 6   | `snapshots` 为空                                                   | `SummaryCards` 不渲染任何 sparkline；首屏不报错；header 的「历史」按钮可点击并跳 `/history` 显示空态 |
| 7   | SSR 渲染（`typeof window === "undefined"`）                        | `useSnapshots` 不访问 localStorage、不抛错；返回 `snapshots: []`；hydrate 后副作用正常启动           |

### 9.2 手工回归建议顺序

在浏览器 DevTools 中：

1. 清空 `finance-dashboard-snapshots-v1` → 刷新 → 等 2 秒 → 检查 localStorage（覆盖 #1）
2. 不改动刷新两次 → 数组长度保持（覆盖 #2）
3. 修改一笔余额 → 2 秒后 DevTools 查看最后一条 snapshot.summary.net 变化（覆盖 #3）
4. 删掉一个 item → 进 `/history` → ComparisonPanel 选昨天与今天 → 展开「已删除」看到条目（覆盖 #4）
5. 把 `snapshots-v1` 手动改成只包含今天一条 → 刷新 → 首屏变化标签应显示「积累中」（覆盖 #5）
6. 把 `snapshots-v1` 改成 `[]` → 刷新 → 首屏不报错、sparkline 不渲染（覆盖 #6）
7. `bun run build && bun run preview` 启动后 view-source 查首屏 HTML 不抛错；客户端 hydrate 后 2 秒生成快照（覆盖 #7）

---

## 10. Correctness Properties（设计级不变量）

下面是本 feature 要维持的不变量，若未来引入 PBT（property-based testing）时可直接落为属性。

1. **快照唯一性**：`∀ snaps, snaps.map(s => s.date) 中每个 date 至多出现一次`
2. **升序性**：`∀ i < j, snaps[i].date <= snaps[j].date`
3. **Summary 一致性**：`∀ snap, snap.summary === summarize(items_at_capture, rates_at_capture)`
4. **Item 粒度保真**：`buildSnapshot(items, rates).items.length === items.length`，`cnyAmount` 仅为自身折算，不含子项
5. **diff 对称性**：`diffSnapshots(a, b).summaryDelta[k] === -diffSnapshots(b, a).summaryDelta[k]`
6. **delta 基准单调性**：若 baseline.summary[k] 相同，`calcDelta(..., ...).absolute` 只由 latest 决定
7. **空数据安全性**：`snapshots = []` 时所有 selector 返回空值/ null，绝不抛错

---

## 11. 文件清单

### 修改

| 文件                                      | 改动                                                                               |
| ----------------------------------------- | ---------------------------------------------------------------------------------- |
| `src/lib/finance-store.ts`                | 新增所有 snapshot 相关类型、纯函数、`useSnapshots` hook；不改动现有导出            |
| `src/components/finance/SummaryCards.tsx` | Props 扩展 sparkline 与 delta；渲染 sparkline 与变化标签                           |
| `src/routes/index.tsx`                    | 调用 `useSnapshots`；传递 sparkline/delta 到 `SummaryCards`；header 加「历史」按钮 |

### 新增

| 文件                                         | 说明                                            |
| -------------------------------------------- | ----------------------------------------------- |
| `src/components/finance/Sparkline.tsx`       | 纯 SVG sparkline 组件                           |
| `src/components/finance/TrendChart.tsx`      | recharts 折线图 + 指标/时间范围切换             |
| `src/components/finance/ComparisonPanel.tsx` | 日期选择 + 调 diff + 组装 DiffSummary/DiffItems |
| `src/components/finance/DiffSummary.tsx`     | 7 指标 delta 渲染                               |
| `src/components/finance/DiffItems.tsx`       | Item 级 diff 分组渲染（含已删除折叠组）         |
| `src/routes/history.tsx`                     | 二级页路由                                      |

### 自动生成（不手动编辑）

- `src/routeTree.gen.ts`（TanStack Router 在 dev server 启动时自动刷新）

---

## 12. 依赖

- **无新增** npm 依赖
- 复用：
  - `recharts`（已装，用于 TrendChart）
  - `lucide-react`（已装，`History` icon）
  - `@tanstack/react-router` 的 `createFileRoute` / `<Link>`
  - shadcn/ui：`Button / Collapsible / Select`（或原生 `<select>`，与现有风格一致）

---

## 13. 性能考量

- **快照写入频率**：debounce 2 秒上限，1 天内最多覆盖数百次，localStorage 写入量可控
- **读取成本**：mount 时一次性 `JSON.parse`；后续 selector 全部通过 `useMemo` 派生，依赖变化时才重算
- **Sparkline 渲染**：纯 SVG path，30 个点量级，对首屏首绘无压力
- **TrendChart**：recharts 对 1000 个点（约 3 年每日）无压力；超过时可在后续引入采样（本期不做）
- **内存**：10 MB 量级在几年内安全，不做主动清理（YAGNI）

---

## 14. 安全考量

- 数据纯 localStorage，与现有 items 同 origin 隔离模型
- 不引入任何网络请求
- 不处理密码 / PII
- 无新增安全面

---

## 15. Decision Log（关键决策记录）

> 以下 5 条为 brainstorming 阶段已与用户对齐的结论，作为后续实现的硬约束；任何偏离都必须先回到这里更新。

### Decision 1：快照触发策略 = 打开时 + debounce 2 秒

**决定**：每日最多一条快照。打开应用时若当天无快照则生成一条；之后有修改则 debounce 2 秒后覆盖当日快照。

**理由**：

- 不增加用户操作负担（无需手动点「保存快照」）
- 打开即生成保证「只要你看过净资产，就有记录」
- debounce 避免连续修改产生中间态快照
- 覆盖而非追加保证"每天只有一个权威状态"

**否决项**：

- 手动触发按钮（增加心智负担，违背高频自动化原则）
- 每次修改即刻写（写入过于频繁，localStorage 抖动）

### Decision 2：快照数据粒度 = summary + 每项 CNY 金额 + 冗余元数据

**决定**：每条 snapshot 存 `Summary`（8 个聚合指标）+ 每个 item 的 `SnapshotItem { id, name, category, cnyAmount, parentId }`。

**理由**：

- summary 支持快速趋势图渲染，不需要每次重算
- item 粒度支持任意两天 diff；冗余存 `name/category/parentId` 保证即使 item 被删除也能显示完整信息
- `cnyAmount` 为「自身折算」不含子项，diff 才能精准按 item 粒度比较
- 不存原始 currency/amount，因 diff 展示以 CNY 为主口径，减少存储空间

**否决项**：

- 只存 summary（无法做 item diff，痛点回归）
- 存 Item 完整快照（浪费空间 + 汇率变动时历史数据会混乱）

### Decision 3：展示位置 = 首屏轻量 + 二级页深度

**决定**：首屏净资产卡加 sparkline + 变化标签；深度功能（趋势图、快照对比）放 `/history` 二级页。

**理由**：

- 遵循 product-roadmap 决策原则 #2「不破坏一眼看懂净资产」
- 首屏信息密度可控（sparkline 半透明、变化标签一行）
- 高阶用户通过 header 「历史」按钮深度探索
- 为后续资产配置分析等能力预留二级页架构

**否决项**：

- 把趋势图塞首屏（信息超载）
- 只做二级页不加 sparkline（错过「活起来」的视觉升级）

### Decision 4：已删除项目处理 = diff 中默认折叠

**决定**：`diff` 视图中，`kind === "removed"` 的条目放入独立折叠组，默认**折叠**；用户点击展开后可见。

**理由**：

- 大部分时候用户关注的是"我买了什么 / 我涨跌了什么"，而非"我删了什么"
- 但删除记录有审计价值，不能直接隐藏
- 折叠是"可选深度信息"的标准范式（使用 shadcn Collapsible）

**否决项**：

- 默认展开（污染主视线）
- 直接隐藏（丢失审计路径）
- 单独做一页「回收站」（过度设计）

### Decision 5：首屏变化标签 = 「本月」+「今年」双口径

**决定**：首屏净资产卡的变化标签同时展示「本月 +X」和「今年 +X」两个时间维度，一行展示。

**理由**：

- 单一 MoM/YoY 口径信息量不足，双口径覆盖短/中期视角
- 月度变化回答「最近是否在变好」，年度变化回答「今年整体表现」
- 一行紧凑格式：`本月 +¥X (+X%) · 今年 +¥X (+X%)`，不挤占布局
- 两者均不可用时该行不渲染，零污染

**否决项**：

- 只做月度（中长期视角缺失）
- 做 7 天 / 30 天 / 90 天三档（选择负担，且与 TrendChart 的时间范围重复）
- 把变化放二级页（失去"一眼看成长"的最大价值）

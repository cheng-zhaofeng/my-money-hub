# Design Document

## Overview

AllocationSection 是一张新增的首页卡片，通过 Tabs 提供 `分类占比` / `项目 Treemap` / `目标 vs 实际` 三视图。所有数据源自已有的 `useFinance()` + `summarize()` + `buildTree()` + `calcItemTotal()`，只新增一个独立的 localStorage key（`finance-dashboard-allocation-target-v1`）用于目标配置。`recharts`、`shadcn/ui` 的 Tabs/Dialog/Slider/Progress 均已在项目中，零新依赖。

---

## 1. 文件结构决策

**决策：两个新文件 + 一处最小修改**

```
src/
├── lib/
│   └── allocation-target.ts         # 新增：Target 的 load / save / validate / DEFAULT
├── components/finance/
│   └── AllocationSection.tsx        # 新增：Tabs 容器 + 三个内部子视图 + 编辑 Dialog
└── routes/
    └── index.tsx                    # 最小修改：在 AllItemsSection 之前插入 <AllocationSection />
```

**为什么不拆成 4 个文件（顶层 + 3 个视图）？**

- 三个子视图共享同一组派生数据（`Asset_Base`、`rootsByCategory`、`catTotals`、空态判断），拆分会让这些常量要么重复计算，要么通过 props 向下穿透，引入无价值的样板。
- 参考现有惯例：`CategorySection.tsx` 内部已有 `TreeRow` / `EditRow` / `AddRow` / `CurrencySelect` 四个子组件同文件共存；`ExchangeRateSettings.tsx` 也把 Dialog 内容放在同一文件。AllocationSection 复杂度同级。
- YAGNI：三个视图目前没有独立复用场景。如果后续被拆到独立路由或 Settings 页面再抽离成本更低。

**为什么把 Target I/O 拆到 `src/lib/allocation-target.ts`？**

- R5.5 / R5.6 要求对损坏的存储做检测与默认值回写，是纯数据校验逻辑，与 React 无关。
- R6.5 明确鼓励新 helper 以独立文件形式存在，避免污染 `finance-store.ts`。
- 便于后续加单元测试（validate 是标准的纯函数）。

**单文件内部结构示意（AllocationSection.tsx）：**

```
// Main export
AllocationSection()            // Tabs shell + shared derivations
// Internal subviews
CategoryShareView()            // recharts PieChart (donut)
ItemTreemapView()              // recharts Treemap + concentration banner
TargetCompareView()            // Progress bars + "编辑目标" button
TargetEditDialog()             // shadcn Dialog + Sliders
// Small helpers
EmptyState()                   // shared "暂无资产数据" card
formatPercent(n)               // 1-decimal "%"
```

---

## 2. 数据流

```
useFinance()
  ├── items: Item[]       (source of truth from localStorage)
  ├── rates: ExchangeRates
  └── ready: boolean
        │
        ▼
AllocationSection (derives once per render, useMemo):
  ├── s = summarize(items, rates)
  │     → Asset_Base = s.broad            // = cash + investment + frozen
  │     → catTotals  = { cash, investment, frozen }
  │     → liability  = s.liability
  │
  ├── roots = buildTree(items)
  │     → rootTotals: Array<{
  │           id, name, category, cny = calcItemTotal(root, rates)
  │         }>
  │     → filter roots where category !== "liability"
  │     → used by ItemTreemapView
  │
  └── target = useAllocationTarget()      // independent state + localStorage
        → used by TargetCompareView
```

**不重复计算原则**：所有视图都从 `Asset_Base` / `catTotals` / `rootTotals` 派生，不再各自调用 `summarize`。派生在 `AllocationSection` 顶层用 `useMemo(..., [items, rates])` 计算一次，通过 props 传入子视图。

**SSR 路径**：`ready === false` 时 `items` / `rates` 都是 `useFinance()` 的 SSR 默认值，此时 `AllocationSection` 渲染 skeleton（一个等高占位卡），不调用 recharts。

---

## 3. 三个 Tab 的实现要点

### 3.1 CategoryShareView（分类占比）

```
recharts.PieChart
  └── Pie
        data = [
          { name: "现金",   value: catTotals.cash,       tone: "var(--cat-cash)" },
          { name: "投资",   value: catTotals.investment, tone: "var(--cat-investment)" },
          { name: "冻结",   value: catTotals.frozen,     tone: "var(--cat-frozen)" },
        ]
        innerRadius = "55%"     // donut
        outerRadius = "80%"
        paddingAngle = 2
        labelLine = false
        // Cell children inject `fill: entry.tone`
  └── Tooltip: custom renderer → "名称 ¥金额 · X.X% of Asset_Base"
  └── Legend:  show 4 rows (cash / investment / frozen + liability as info row)
ResponsiveContainer width="100%" height={280}
```

- 百分比基数一律用 `Asset_Base`。
- 负债在图表**外**以一行独立展示：`总负债 ¥X · 占比基数不含负债`，字号与图例一致。
- 空态 (R2.5)：`Asset_Base === 0 && liability !== 0` → 渲染 `<EmptyState>当前仅有负债，暂无资产占比可展示</EmptyState>`。
- 完全空态 (R1.5)：`Asset_Base === 0 && liability === 0` → `<EmptyState>暂无资产数据，先去添加几项吧</EmptyState>`。

### 3.2 ItemTreemapView（项目 Treemap）

```
// Prepare data (useMemo)
assetRoots = roots.filter(r => r.category !== "liability")
treemapData = assetRoots.map(r => ({
  name: r.name,
  size: calcItemTotal(r, rates),          // 面积 ∝ CNY 总额（含子项）
  category: r.category,
  tone: CATEGORY_META[r.category].tone,
  percent: size / Asset_Base,
}))

recharts.Treemap
  data = treemapData
  dataKey = "size"
  aspectRatio = 4/3
  stroke = var(--background)
  // custom content renderer:
  //   - fill = entry.tone
  //   - stroke = percent > 0.2 ? var(--destructive) : var(--background)
  //   - strokeWidth = percent > 0.2 ? 2 : 1
  //   - text: render name + formatPercent(percent) when rect width > ~60 && height > ~28
  ResponsiveContainer width="100%" height={320}
  Tooltip: custom → "name · 分类中文名 · ¥金额 · X.X%"

// Concentration banner (above treemap)
hot = treemapData.filter(d => d.percent > 0.20)
if (hot.length > 0):
  render: "以下项目占比超过 20%：{names.join("、")}，资产集中度较高"
  with icon (lucide AlertTriangle) and var(--destructive) tone
```

- Treemap 只看**根节点**（R3.2 / R5.3），避免父子双计。
- 负债 item 不进 Treemap（R3.3）。
- 空态 (R3.8)：`Asset_Base === 0` → 同 3.1 的 EmptyState。
- 集中度阈值 20% 固化为 `const CONCENTRATION_THRESHOLD = 0.20`。

### 3.3 TargetCompareView（目标 vs 实际）+ TargetEditDialog

```
// Derived
actual = {
  investment: Asset_Base > 0 ? catTotals.investment / Asset_Base * 100 : 0,
  cash:       Asset_Base > 0 ? catTotals.cash       / Asset_Base * 100 : 0,
  frozen:     Asset_Base > 0 ? catTotals.frozen     / Asset_Base * 100 : 0,
}
rows = ["investment", "cash", "frozen"].map(cat => ({
  cat,
  targetPct: target[cat],          // integer 0..100
  actualPct: actual[cat],          // float
  deviation: actual[cat] - target[cat],
  tone: CATEGORY_META[cat].tone,
}))

// UI per row
<div class="flex items-center gap-3">
  <span tone-dot />
  <span>{CATEGORY_META[cat].label}</span>
  <span>目标 {targetPct}%</span>
  <Progress value={actualPct} class="flex-1" style={{ "--progress-color": tone }}/>
  <span>实际 {formatPercent(actualPct)}</span>
  <span class={deviation >= 0 ? "over" : "under"}>
    偏差 {deviation >= 0 ? "+" : "−"}{formatPercent(Math.abs(deviation))}
  </span>
</div>

// Footer note
<p class="text-xs text-muted-foreground">负债不参与目标配置</p>

// 编辑按钮 → TargetEditDialog
```

**TargetEditDialog**：

```
local draft state: useState<Target>(initial = current target)
sum = draft.investment + draft.cash + draft.frozen
valid = sum === 100

<Dialog>
  <DialogHeader>编辑目标配置</DialogHeader>
  // For each of investment/cash/frozen:
  //   <label> + <Slider min=0 max=100 step=1 value={[draft[cat]]} onChange/>
  //   + <Input type="number" value={draft[cat]}> (双向绑定)
  <div>合计：{sum}%</div>
  {!valid && <p class="text-destructive">三项之和必须为 100%</p>}
  <DialogFooter>
    <Button variant="ghost" onClick={close}>取消</Button>
    <Button disabled={!valid} onClick={() => { save(draft); close(); }}>保存</Button>
  </DialogFooter>
</Dialog>
```

- 取消 / 关闭 / ESC / 遮罩点击都只关闭 Dialog，不落盘（R4.7）。
- 保存成功后通过 `setTarget(draft)` 触发父视图 rerender，对比条立即更新（R4.6）。
- `Asset_Base === 0` 时实际显示 `0.0%`，偏差 = `-target%`，编辑仍可用（R4.8）。

---

## 4. Allocation_Target 读写与校验（`src/lib/allocation-target.ts`）

```ts
// --- Types ---
export interface AllocationTarget {
  investment: number; // integer 0..100
  cash: number;
  frozen: number;
}

// --- Constants ---
export const TARGET_STORAGE_KEY = "finance-dashboard-allocation-target-v1";
export const DEFAULT_TARGET: AllocationTarget = { investment: 60, cash: 30, frozen: 10 };

// --- Pure validator ---
// Returns true iff every field is an integer in [0, 100] AND sum === 100.
export function isValidTarget(x: unknown): x is AllocationTarget { ... }

// --- SSR-safe I/O ---
// Read; if missing / JSON-invalid / fails isValidTarget → write DEFAULT and return DEFAULT.
// Note the side-effect on corruption (R5.5 / R5.6): "use default and re-write".
export function loadAllocationTarget(): AllocationTarget { ... }
export function saveAllocationTarget(t: AllocationTarget): void { ... }

// --- React hook (thin) ---
// Reads on mount (useEffect), exposes [target, setTarget].
// setTarget writes through to localStorage.
// While SSR / pre-mount, returns DEFAULT_TARGET.
export function useAllocationTarget(): [AllocationTarget, (t: AllocationTarget) => void] { ... }
```

**校验细节（R5.5、R5.6）**：

- 每个字段必须是 integer（`Number.isInteger`）。
- 每个字段必须在 `[0, 100]` 闭区间。
- 三项之和必须严格等于 100。
- 任一条件不满足 → 视为损坏 → `saveAllocationTarget(DEFAULT_TARGET)` 并返回 `DEFAULT_TARGET`。

**SSR 安全**：所有 `localStorage` 访问均通过 `typeof window === "undefined"` 守卫。`useAllocationTarget` 首次渲染返回 `DEFAULT_TARGET`，`useEffect` 内再 `setState(loadAllocationTarget())`，避免 SSR 水合不匹配。

---

## 5. 颜色映射

统一引用 `CATEGORY_META[cat].tone`（对应下方 CSS 变量），**不新增颜色常量**：

| Category     | `CATEGORY_META.tone` 字符串 | CSS 变量           | 定义位置（styles.css） |
| ------------ | --------------------------- | ------------------ | ---------------------- |
| `cash`       | `var(--cat-cash)`           | `--cat-cash`       | `:root` & `.dark`      |
| `investment` | `var(--cat-investment)`     | `--cat-investment` | `:root` & `.dark`      |
| `frozen`     | `var(--cat-frozen)`         | `--cat-frozen`     | `:root` & `.dark`      |
| `liability`  | `var(--cat-liability)`      | `--cat-liability`  | `:root` & `.dark`      |

**偏差符号颜色**：

- 超配（deviation > 0）→ `var(--cat-investment)` 或 `var(--cat-cash)`，与 `SummaryCards` 的涨色一致；
- 欠配（deviation < 0）→ `var(--cat-liability)`，与 `SummaryCards` 的跌色一致；
- 集中度高亮描边 → `var(--destructive)`。

**Treemap Cell 填充**：直接用 `CATEGORY_META[item.category].tone`；描边根据阈值在 `var(--background)` / `var(--destructive)` 之间切换。

---

## 6. SSR 安全策略

| 访问点                        | 守卫方式                                               |
| ----------------------------- | ------------------------------------------------------ |
| `localStorage` (读/写 Target) | `typeof window === "undefined"` 早返回 DEFAULT / no-op |
| `useEffect` 内初次加载 Target | 天然只在浏览器端执行                                   |
| recharts 图表渲染             | 仅在 `ready === true` 分支下挂载；SSR 渲染 skeleton    |
| `ResponsiveContainer`         | recharts 自带 ResizeObserver，客户端才激活             |

**与 `useSnapshots` 的一致做法**：`useAllocationTarget` 首次 render 返回常量 `DEFAULT_TARGET`（SSR 输出稳定），mount 后 `useEffect` 再读 localStorage 并 `setState`。后续写操作通过 `setTarget` 同步到 state + localStorage。

---

## 7. 错误/边界处理

| 场景                                    | 行为                                                                                                               | 依据             |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------- |
| `ready === false`（加载中）             | 渲染等高 skeleton 卡片，不挂载 recharts                                                                            | R1.4             |
| `Asset_Base === 0` 且 `liability === 0` | 三个 tab 分别渲染 `<EmptyState>暂无资产数据，先去添加几项吧</EmptyState>`                                          | R1.5             |
| `Asset_Base === 0` 且 `liability > 0`   | CategoryShareView 显示"当前仅有负债，暂无资产占比可展示"；Treemap 同 R1.5 空态；TargetCompareView 实际=0，允许编辑 | R2.5, R3.8, R4.8 |
| Target localStorage 损坏或缺失          | 写回 DEFAULT，返回 DEFAULT                                                                                         | R5.5, R5.6       |
| Target Dialog 中合计 ≠ 100              | 保存按钮 disabled，提示"三项之和必须为 100%"                                                                       | R4.5             |
| 四舍五入后百分比之和 ≠ 100%             | 允许显示误差，不强制归一化                                                                                         | R5.4             |
| 某个 Treemap 矩形过小放不下文字         | 只在 tooltip 中呈现；矩形仍可点击 hover                                                                            | R3.4             |
| item 列表非常大（>200 roots）           | 无特殊处理（Treemap 对节点数健壮）；超过 20% 的项目才进 banner                                                     | R3.6             |
| `rates` 值为 0 / NaN                    | 上游 `useFinance` 已保证默认值；本组件不做额外防御（YAGNI）                                                        | —                |

---

## 8. 对 `src/routes/index.tsx` 的最小侵入

**插入位置决策**：`AllItemsSection` **之前**（即 CategorySection 网格之后、AllItemsSection 之前）。

**理由**：

- `CategorySection` 网格展示的是"按分类分组的明细列表"，AllocationSection 的 `分类占比` 视图是对其的**可视化概括**，紧跟其后阅读顺序最自然（先看分类分组 → 再看分类占比 → 最后看全量扁平列表）。
- `AllItemsSection` 已经是"全部扁平项目"的终点视图，把 AllocationSection 放在它之前保证 `全部项目` 仍然是页面底部的长列表收尾。
- 不动 `SummaryCards`，满足 R1.6 与 Roadmap 决策原则"不破坏一眼看懂净资产"。

**Diff 形状（仅 2 处改动）**：

```tsx
// 1) import 新增一行
import { AllocationSection } from "@/components/finance/AllocationSection";

// 2) 在 CategorySection 网格与 AllItemsSection 之间插入
  <div className="mt-8 grid gap-5 lg:grid-cols-2">
    {order.map((cat) => ( <CategorySection ... /> ))}
  </div>

+ {/* 资产配置分析 */}
+ <div className="mt-8">
+   <AllocationSection items={items} rates={rates} />
+ </div>

  <div className="mt-8">
    <AllItemsSection items={items} rates={rates} />
  </div>
```

不改 `ready` 守卫的位置（AllocationSection 整体仍然在 `{ready && (...)}` 块内）。不改 header、footer、toaster。

---

## 9. 不做的事（Non-Goals）

- **不**加新的 CategoryShareView / ItemTreemapView / TargetCompareView 顶层 export（仅 `AllocationSection` 对外）。
- **不**给 `finance-store.ts` 新增类型或字段。
- **不**修改 `src/components/ui/` 下任何 shadcn 组件。
- **不**为 Treemap 实现交互钻取（点击进入子项目），超出 requirements 范围。
- **不**为"应急资金健康度"做准备（Roadmap P0-B 的另一子项，后续 spec 再做）。
- **不**做动画或粒子效果；使用 shadcn + recharts 默认过渡。

---

## 10. Correctness Properties

_A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees._

> **Prework note**：本 spec 的绝大多数验收项要么是 UI/文案要求（静态渲染检查，用 example test 即可），要么是集成点检查（`summarize` 与 Tab 数字一致，用快照或 example 即可）。真正适合 PBT 的是两个纯函数语义：**Target 校验/回写** 与 **Treemap 求和不重复计数**。本项目当前尚未接入测试框架，correctness properties 作为规格写清；tasks 阶段若接入 vitest + fast-check 再落地。

### Property 1: Target 校验的幂等性

_For any_ value `v` read from `finance-dashboard-allocation-target-v1`, `loadAllocationTarget()` always returns an `AllocationTarget` where every field is an integer in `[0, 100]` and the three fields sum to exactly `100`. Equivalently: `isValidTarget(loadAllocationTarget()) === true` holds for every possible storage state (missing key, non-JSON string, valid JSON of wrong shape, valid target, corrupted target).

**Validates: Requirements 4.1, 5.5, 5.6**

### Property 2: Target 保存的 round-trip

_For any_ `t: AllocationTarget` with `isValidTarget(t) === true`, after calling `saveAllocationTarget(t)`, the next `loadAllocationTarget()` returns a value deep-equal to `t` (no default fallback, no mutation).

**Validates: Requirements 4.6, 5.5**

### Property 3: Asset_Base 与 SummaryCards 一致

_For any_ `items: Item[]` and `rates: ExchangeRates`, the `Asset_Base` used by AllocationSection equals `summarize(items, rates).broad`. That is, AllocationSection never recomputes the base from scratch; it always reads from `summarize`.

**Validates: Requirements 5.2**

### Property 4: Treemap 总和 = Asset_Base（无重复计数）

_For any_ `items: Item[]` and `rates: ExchangeRates` with `summarize(items, rates).broad > 0`, the sum of `size` fields over the Treemap data array (roots only, liability-excluded) equals `summarize(items, rates).broad` up to floating-point epsilon. This guarantees父子不被双计。

**Validates: Requirements 3.2, 5.3**

### Property 5: 偏差符号正确性

_For any_ `target: AllocationTarget` and `actual: { investment, cash, frozen }` in `[0, 100]`, for each category `c`, the displayed `deviation` equals `actual[c] - target[c]`. Specifically: `deviation > 0` shows "+", `deviation < 0` shows "−", `deviation === 0` shows "+0.0%"（统一非负展示）.

**Validates: Requirements 4.2, 4.3**

---

## 11. Testing Strategy（规格层面）

- **Example tests**（tasks 阶段可选落地）：三种空态文案渲染、Tabs 默认激活"分类占比"、Dialog 保存/取消路径、集中度 banner 有/无切换。
- **Property tests**（如接入 fast-check）：Property 1–5 均可直接实现，输入空间小（`Category` 四元组 + integer[0,100]^3），100 次迭代足够覆盖。
- **无测试框架场景**：以上 Property 作为 spec 文档约束；实现时通过类型系统（`isValidTarget` 的类型守卫）+ 代码审阅保证。

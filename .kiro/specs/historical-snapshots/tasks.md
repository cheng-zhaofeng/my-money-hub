# Implementation Plan: 历史快照 + 净资产趋势（historical-snapshots）

## Overview

按「数据模型 → 纯函数 → hook → 原子组件 → 首屏集成 → 二级页 → 回归」的层级顺序小步推进。每个 task 独立可验证、可 diff，不出现「实现整个 X」级别的粗粒度工作。严格对齐 design.md 的 5 条 Decision、7 条 when-then（§9.1）、7 条 Correctness Property（§10）以及 requirements.md 的 9 条 Requirement，不扩大范围。

- 语言：TypeScript 5.8（strict），双引号、trailing comma、100 列
- 运行时：React 19 + TanStack Start（SSR）+ Cloudflare Workers
- 不引入新依赖、不引入测试框架；测试以 design §9.1 的 when-then 作为人工验收 checklist 内嵌到相应 task 的 verification 小节
- 每个 task 完成的最小验证：`bun run lint` 通过（改到 TSX/TS 时）+ TypeScript 编译通过（通过 `bun run build` 验证）+ 必要时浏览器手工触发

## Task Dependency Graph (Mermaid)

```mermaid
graph LR
  %% Group 1: 数据模型与纯函数
  T11[1.1 Snapshot 类型] --> T12[1.2 toDateString]
  T11 --> T13[1.3 buildSnapshot]
  T12 --> T13
  T11 --> T14[1.4 calcDelta]
  T12 --> T14
  T11 --> T15[1.5 diffSnapshots]
  T11 --> T16[1.6 extractSeries]
  T12 --> T16

  %% Group 2: Hook 层
  T13 --> T21[2.1 useSnapshots mount + SSR]
  T21 --> T22[2.2 debounce 生成/覆盖副作用]
  T22 --> T23[2.3 selectors 派生]
  T14 --> T23
  T15 --> T23
  T16 --> T23

  %% Group 3: 原子组件
  T31[3.1 Sparkline.tsx]

  %% Group 4: 首屏集成
  T23 --> T41[4.1 SummaryCards Props 扩展]
  T31 --> T41
  T41 --> T42[4.2 净资产大卡 Sparkline + 变化标签]
  T41 --> T43[4.3 4 张小卡 Sparkline]
  T42 --> T44[4.4 index.tsx 接线 useSnapshots]
  T43 --> T44
  T44 --> T45[4.5 header 历史按钮]

  %% Group 5: 二级页
  T23 --> T51[5.1 history.tsx 路由骨架]
  T16 --> T52[5.2 TrendChart.tsx]
  T51 --> T52
  T15 --> T53[5.3 DiffSummary.tsx]
  T15 --> T54[5.4 DiffItems.tsx 分组 + 已删除折叠]
  T53 --> T55[5.5 ComparisonPanel.tsx]
  T54 --> T55
  T51 --> T55
  T52 --> T56[5.6 history.tsx 装配 + 空态分发]
  T55 --> T56
  T45 --> T56

  %% Group 6: 回归
  T56 --> T61[6.1 lint + build]
  T61 --> T62[6.2 手工回归 7 条]
```

## Tasks

- [x] 1. 数据模型与纯函数层（src/lib/finance-store.ts 末尾新增）
  - [x] 1.1 新增 Snapshot 相关 TypeScript 类型
    - 在 `src/lib/finance-store.ts` **末尾**新增 `SummaryKey` / `Summary` / `SnapshotItem` / `DailySnapshot` / `Delta` / `Point` / `ItemChange` / `SnapshotDiff` 全部 `export`
    - 类型定义严格对齐 design §3.1；不改动任何既有 export
    - 依赖：无
    - Requirements: R9.2, R9.5
    - Verification:
      - `bun run build` 通过（tsc 零错误）
      - 既有 `Item` / `ExchangeRates` / `useFinance` / `summarize` 等导出不动，grep 确认
      - 文件末尾追加而非插入中部，保证 diff 最小

  - [x] 1.2 新增 `toDateString(d: Date): string` 辅助
    - 基于**本地时区**派生 `YYYY-MM-DD`（`getFullYear / getMonth+1 / getDate`，padStart 2 位），不使用 `toISOString`
    - 写为 `function`（不 export 也可）或 `export function` 视 1.3/1.4/1.6 是否跨文件复用；本 spec 全部调用方都在同文件，内部私有即可
    - 依赖：1.1
    - Requirements: R1.10
    - Verification:
      - 手写单测 checklist：`toDateString(new Date(2025, 0, 5, 2, 0))` 返回 `"2025-01-05"`（凌晨 2 点仍是本日）
      - 在浏览器 console 调用验证，任意时区下 0-23 点返回的 day 与 `new Date().getDate()` 一致

  - [x] 1.3 实现 `buildSnapshot(items, rates, now?): DailySnapshot`
    - 字段：`date = toDateString(now ?? new Date())`、`capturedAt = (now ?? new Date()).getTime()`、`summary = summarize(items, rates)`、`items.length === items.length`
    - 每个 `SnapshotItem.cnyAmount = toCNY(item.amount, item.currency, rates)`（**仅自身**，不累加子项；保留 design §4.1 明确约束）
    - 冗余存 `id / name / category / parentId` 四字段；不存原始 amount/currency（design Decision 2）
    - 依赖：1.1, 1.2
    - Requirements: R1.8, R1.9, R6.1
    - Verification:
      - Property check（Correctness Property #3 §10.3）：`buildSnapshot(items, rates).summary` 深等于 `summarize(items, rates)`
      - Property check（§10.4）：`buildSnapshot(items, rates).items.length === items.length`
      - 对含子项目的数据构造调用：父 item 的 `cnyAmount` 只反映自身 amount 折算、不等于 `calcItemTotal` 结果

  - [x] 1.4 实现 `calcDelta(snapshots, key, cutoff, now?): Delta | null`
    - 基准日：`cutoff === "month"` → 当月 1 号 `YYYY-MM-01`；`cutoff === "year"` → 当年 `YYYY-01-01`（用 `toDateString` 对 `new Date(y, m, 1)` 派生）
    - 基准快照选择（严格对齐 design §4.2）：
      1. 优先 `date === 基准日`
      2. 否则取 `date < 基准日` 中最大的
      3. 若仍无（全部 snapshots.date >= 基准日）→ 取 `snapshots[0]`
    - latest = `snapshots.at(-1)`；`latest === baseline` → 返回 `null`
    - `percent = baseline.summary[key] === 0 ? 0 : absolute / Math.abs(baseline.summary[key])`
    - `absolute = latest.summary[key] - baseline.summary[key]`；`baselineDate = baseline.date`
    - 依赖：1.1, 1.2
    - Requirements: R2.6, R2.7, R2.8, R2.9
    - Verification:
      - 空 snapshots → `null`（R7.7 空数据安全性不变量）
      - 单条 snapshots 且该条在 cutoff 之前 → baseline 与 latest 相同 → `null`（when-then #5 预期）
      - baseline.summary[key] === 0 且 latest.summary[key] !== 0 → `percent === 0`，不 NaN / Infinity

  - [x] 1.5 实现 `diffSnapshots(a, b): SnapshotDiff`
    - `summaryDelta[k] = b.summary[k] - a.summary[k]` for 全部 7 个 SummaryKey
    - Item 按 `id` 配对；规则对齐 design §4.3 / requirement R5.7
    - `ItemChange.name / category` 取 b 为主，b 无则取 a（requirement R5.8）
    - 依赖：1.1
    - Requirements: R5.6, R5.7, R5.8, R6.1
    - Verification:
      - Property check（§10.5 对称性）：`diffSnapshots(a, b).summaryDelta[k] === -diffSnapshots(b, a).summaryDelta[k]`
      - 纯配对逻辑：a 独有 → removed；b 独有 → added；两侧等额 → unchanged；两侧不等 → changed

  - [x] 1.6 实现 `extractSeries(snapshots, key, range, now?): Point[]`
    - 窗口天数：`7d=7 / 30d=30 / 90d=90 / 1y=365 / all=不过滤`
    - 过滤规则：保留 `date >= toDateString(new Date(now - windowDays * 86400000))` 的点
    - 返回严格按 date 升序的 `{ date, value: snapshot.summary[key] }[]`
    - 依赖：1.1, 1.2
    - Requirements: R4.6, R4.7, R4.8
    - Verification:
      - 空 snapshots → `[]`（不抛错）
      - `range="all"` 返回全量
      - 以 range="30d"、构造 60 条跨 60 天的 snapshots → 返回 30 条（或稍少，视边界）

- [ ] 2. Hook 层：`useSnapshots`（写在 finance-store.ts 末尾）
  - [x] 2.1 实现 `useSnapshots` 的 mount + localStorage 读取 + SSR 守卫
    - 签名与 design §5.1 完全一致：`useSnapshots(items, rates, ready)` 返回 7 个字段
    - mount 时 `useEffect(() => {...}, [])`：`typeof window === "undefined"` → 直接 return（状态保持 `[]`）
    - 读 `finance-dashboard-snapshots-v1`；JSON.parse 抛异常 → catch 后静默降级为 `[]`（不 toast、不 throw）
    - 先完成 hook 骨架（state、mount effect、clearAll、**空的** selector 占位返回），debounce 副作用下一个 task 接入
    - 定义 localStorage key 为文件顶部或就近常量 `SNAP_KEY = "finance-dashboard-snapshots-v1"`
    - 依赖：1.3（buildSnapshot 仅作类型与符号存在的前置）
    - Requirements: R7.5, R7.7, R8.1, R8.2, R8.3, R9.1, R9.3
    - Verification (when-then #7)：
      - WHEN SSR 渲染（`typeof window === "undefined"`）THEN `useSnapshots` 不访问 localStorage、不抛错；返回 `snapshots: []`
      - 手工：`bun run build && bun run preview` 启动后 `curl` / view-source 首页，HTML 不含错误文本
      - 浏览器打开后 hydrate，snapshots state 正常读到数组

  - [ ] 2.2 实现生成/覆盖当日快照的 debounce 副作用
    - `useEffect(() => {...}, [items, rates, ready])`
    - 守卫：`ready === false` → 直接 return；`items.length === 0` → 直接 return
    - 启动 `setTimeout(fn, 2000)`；清理函数 `clearTimeout`（确保 items/rates 再次变化时取消上一次）
    - 2 秒后执行：
      1. `snap = buildSnapshot(items, rates)`
      2. 若当前 snapshots 中 `at(-1)?.date === snap.date` → 原地替换末尾
      3. 否则 append 末尾
      4. 持久化到 localStorage（try/catch 吞掉 QuotaExceededError，`console.warn`，不 toast）
      5. `setSnapshots(next)`
    - 严格维持 design §10 不变量 #1（date 唯一）、#2（date 升序）
    - 依赖：2.1, 1.3
    - Requirements: R1.1, R1.2, R1.3, R1.4, R1.5, R1.6, R1.7, R7.6
    - Verification (when-then #1, #2, #3)：
      - WHEN 首次访问 snapshots 为空且 items.length > 0，等 2 秒 → `snapshots.length === 1`，`snapshots[0].date === 今日 Local_Date_String`
      - WHEN 同一天再次刷新、无修改 → 2 秒后替换而非追加；DevTools localStorage 仅一条
      - WHEN 修改某 item.amount，等 2 秒 → 今日 snap 被覆盖；`snapshot.summary.net` 反映新 items
      - 手工 DevTools：清空 `finance-dashboard-snapshots-v1` → 刷新 → 等 2 秒 → 查看 key 存在且仅一条
      - 连续修改 3 次间隔 < 2 秒 → 只触发最后一次，避免中间态落盘

  - [ ] 2.3 实现 6 个 selector：`latest / sparklineFor / deltaSince / seriesFor / diff / clearAll`
    - 全部用 `useMemo` 派生，依赖 `snapshots`（以及 selector 参数时改为返回闭包函数）
    - `latest`: `snapshots.at(-1) ?? null`
    - `sparklineFor(key)`: `extractSeries(snapshots, key, "30d").map(p => p.value)`（返回 `number[]`）
    - `deltaSince(cutoff)`: `calcDelta(snapshots, "net", cutoff)`（本期固定 `"net"`，对齐 design §5.2 修订）
    - `seriesFor(key, range)`: `extractSeries(snapshots, key, range)`
    - `diff(dateA, dateB)`：
      - `dateA === dateB` → `null`
      - 任一 date 找不到 snapshot → `null`
      - 否则 `diffSnapshots(a, b)`
    - `clearAll`: 清空 state + `localStorage.removeItem(SNAP_KEY)`；SSR 守卫
    - 保证空数组安全性（§10.7）：所有 selector 在 `snapshots === []` 时返回空值 / `null`，不抛错
    - 依赖：2.2, 1.4, 1.5, 1.6
    - Requirements: R2.6-R2.9, R4.6-R4.8, R5.4, R5.5, R7.7, R8.3
    - Verification:
      - 构造 `snapshots = []` 手工 console 调用 → 全部 selector 不抛错
      - `sparklineFor("net")` 对 30 天窗口外数据自动截断（依赖 1.6）
      - `diff("2025-01-01", "2025-01-01")` 返回 `null`
      - `diff("not-exist", latest.date)` 返回 `null`

- [ ] 3. 共享原子组件 `Sparkline`
  - [ ] 3.1 新建 `src/components/finance/Sparkline.tsx`
    - Props 签名对齐 design §6.3：`data / width? / height? / color? / strokeWidth? / className?`
    - `data.length < 2` → 返回 `null`（R3.6）
    - 归一化：`min === max` → 全部映射 `y = height / 2`（R3.5）；否则 `y = height - ((v - min) / (max - min)) * height`（R3.4）
    - x 步长 = `width / (data.length - 1)`；输出 `d = "M x0 y0 L x1 y1 ..."`
    - `<svg aria-hidden="true" focusable="false">` + 单 `<path>`，纯 SVG，**不用 recharts**
    - color 默认 `"currentColor"`；stroke-width 默认 1.5；fill `"none"`
    - 依赖：无（仅使用 React + Tailwind className 透传；不依赖本 feature 其他文件）
    - Requirements: R3.4, R3.5, R3.6, R3.7, R8.5
    - Verification:
      - 传 `data = []` / `[1]` → return null；容器不报「data is undefined」
      - 传 `data = [10, 10, 10]` → 渲染一条水平线 `y = height / 2`
      - 传 `data = [1, 2, 3]` → 最后一点位于顶部（y 小）

- [ ] 4. 首屏集成（SummaryCards 改造 + index.tsx 接线 + 历史按钮）
  - [ ] 4.1 扩展 `SummaryCards.tsx` 的 Props（仅加类型与透传，不变视觉）
    - Props 在既有 5 个字段基础上追加全部可选：`netSparkline? / cashSparkline? / usableSparkline? / broadSparkline? / liabilitySparkline?: number[]`，`monthDelta? / yearDelta?: Delta | null`
    - 本 task **只**扩展 Props 类型并向 `Stat` 子组件透传对应 sparkline，不渲染 UI、不引入视觉变化
    - 导入 `Delta` from `@/lib/finance-store`
    - 保持向后兼容：全部新字段可选，不传时行为与当前一致（R7.1）
    - 依赖：1.1（Delta 类型）, 2.3（useSnapshots 返回类型存在）, 3.1
    - Requirements: R7.1
    - Verification:
      - `bun run lint` + `bun run build` 通过
      - 浏览器打开首屏，视觉与改动前完全一致（因为 UI 未变）

  - [ ] 4.2 在净资产大卡内渲染 Sparkline + 「本月 / 今年」变化标签
    - Sparkline 绝对定位 `top-4 right-4`，尺寸 `w-32 h-16`，`opacity-50`，`color: currentColor`（跟随大卡字色）
    - `netSparkline.length < 2` → 不渲染 Sparkline（R2.2）
    - 变化标签位置：`formatMoney(net)` 下方、「广义-负债」提示上方，`text-sm` 单行
    - 新增本地 helper `formatDelta(d: Delta | null): string`（严格对齐 design §6.2）
    - 组合渲染规则：
      - `monthDelta && yearDelta` 都非 null → 单行 `本月 ±¥X (±X%) · 今年 ±¥X (±X%)`（R2.3）
      - 两者任一为 null 且「积累中」条件不成立 → **不渲染**变化标签行（R2.4，不占位、不显示 `—`）
      - `snapshots.length < 2` 且 deltaSince 返回 null → 显示文案 `积累 N 天后可见`（N = `max(1, 2 - snapshots.length)`）（R7.2）
    - 颜色：`absolute >= 0` → `var(--cat-cash)`；`absolute < 0` → `var(--cat-liability)`（R2.5）
    - 依赖：4.1, 3.1
    - Requirements: R2.1, R2.2, R2.3, R2.4, R2.5, R7.1, R7.2
    - Verification (when-then #5, #6)：
      - 手工：`snapshots-v1 = []` → 净资产大卡不渲染 sparkline、不渲染变化标签行（R7.1）
      - 手工：`snapshots-v1` 只含 1 条今日 snap → 变化标签区域显示 `积累 1 天后可见`，不 NaN
      - 手工：造 2 条跨本月 1 号的 snap → 显示 `本月 +¥... (+X%) · 今年 +¥... (+X%)`
      - monthDelta.absolute 为负 → 数值部分用 liability 色

  - [ ] 4.3 在 4 张小卡右下角渲染 Sparkline
    - 传给 `Stat` 子组件一个可选 `sparkline?: number[]`
    - 位置：绝对定位 `bottom-3 right-3`，尺寸 `w-16 h-8`，`opacity-60`，`color: tone`（跟随该卡 tone）
    - `sparkline.length < 2` → 不渲染（R3.2）
    - 净资产那张与大卡共享行为，此处**只处理 4 张小卡**：cash / usable / broad / liability
    - 依赖：4.2
    - Requirements: R3.1, R3.2, R3.3
    - Verification:
      - 手工：造 ≥2 条 snap，4 张小卡右下角可见 sparkline，描边颜色跟随各卡 tone
      - 手工：清空 snapshots → 4 张小卡回到无 sparkline 视觉

  - [ ] 4.4 在 `src/routes/index.tsx` 中调用 `useSnapshots` 并接线 SummaryCards
    - 在 `Index` 组件内 `const snaps = useSnapshots(items, rates, ready)`
    - 传 7 个 sparkline + 2 个 delta 到 `SummaryCards`
    - `ready === false` 分支保持现状（不渲染 Summary/Sections）
    - 依赖：4.3, 2.3
    - Requirements: R2.1, R2.3, R2.4, R3.1, R7.1
    - Verification:
      - `bun run lint` + `bun run build` 通过
      - 浏览器打开首屏正常；props 传递无 TS 错误

  - [ ] 4.5 在 `index.tsx` header 右侧新增「历史」按钮
    - 位于 `ExchangeRateSettings`、`ExportMenu` **之后**（从左到右）
    - 使用 `<Link to="/history">` + shadcn `<Button variant="ghost" size="sm">` + `lucide-react` 的 `History` 图标，文案 `历史`
    - 仅在 `ready === true` 分支内渲染（与既有两个按钮同一个 flex 容器）
    - 依赖：4.4
    - Requirements: R4.1, R4.2, R7.8
    - Verification (when-then #6)：
      - WHEN snapshots 为空 THEN header 的「历史」按钮**仍可点击**并跳 `/history`（此时页面显示空态，见 5.6）
      - 手工：点击按钮浏览器地址栏变为 `/history`
      - 键盘 Tab 可聚焦；图标有语义（或加 `sr-only` 文案）

- [ ] 5. 历史二级页 `/history`
  - [ ] 5.1 新建 `src/routes/history.tsx` 路由骨架
    - 用 `createFileRoute("/history")` + `head` meta（标题 `历史趋势 · 资金看板`）
    - 组件内调 `useFinance()` + `useSnapshots(items, rates, ready)`
    - Header：左侧 `<Link to="/">` 「← 返回」；标题「历史趋势」
    - 主体先渲染占位 `<div>` 或空态文案，TrendChart / ComparisonPanel 下一个 task 接入
    - **不手动编辑** `routeTree.gen.ts`，由 dev server 自动生成
    - 依赖：2.3
    - Requirements: R4.2, R7.3, R8.6
    - Verification:
      - `bun run dev` 启动（或用户手动启动）→ 点 header「历史」按钮进入 `/history` 不报错
      - `bun run build` 产物可正常 SSR（手动 `curl http://localhost:4173/history` 看 HTML 不含错误）

  - [ ] 5.2 新建 `src/components/finance/TrendChart.tsx`
    - Props：`snapshots: DailySnapshot[]`、`seriesFor: (key: SummaryKey, range: TimeRange) => Point[]`
    - 本地 state：`key: SummaryKey`（默认 `"net"`）、`range: TimeRange`（默认 `"30d"`）
    - 指标下拉 7 选项（中文标签对应 design §7.3 / R4.3）；用 shadcn `<Select>` 或原生 `<select>`（与现有风格一致即可）
    - 时间范围切换组 5 选项（7 天 / 30 天 / 90 天 / 1 年 / 全部，R4.4）
    - 空态：`snapshots.length < 2` → 显示中文文案 `数据至少需要 2 天才能绘制趋势，明天再来吧`（R4.9 / R7.4），不渲染 LineChart
    - 图表：recharts `<LineChart>` + `<XAxis dataKey="date" />` + `<YAxis tickFormatter={formatMoney}/>` + 单条 `<Line dataKey="value" stroke={分类色}/>`（R4.10）
    - 线条颜色跟随所选 key 对应的 CSS 变量（`--cat-net / --cat-cash / --cat-investment / --cat-frozen / --cat-liability / --cat-cash` 等；`usable` / `broad` 参考 SummaryCards 现有映射）
    - 依赖：5.1, 1.6, 2.3（Point / SummaryKey 类型、seriesFor 行为）
    - Requirements: R4.3, R4.4, R4.5, R4.9, R4.10, R7.4
    - Verification:
      - 手工：造 ≥2 条 snap → 折线正常绘制
      - 手工：只 1 条 snap → 显示空态文案，不渲染 SVG
      - 切换指标 → 线条颜色随 key 变化
      - 切换 range=7d → 点数 ≤ 8

  - [ ] 5.3 新建 `src/components/finance/DiffSummary.tsx`
    - Props：`summaryDelta: Record<SummaryKey, number>`
    - 渲染 7 个 badge（顺序：净资产 / 现金 / 投资 / 冻结 / 负债 / 可动用 / 广义）
    - 颜色规则：`delta > 0` → `var(--cat-cash)`；`delta < 0` → `var(--cat-liability)`；`delta === 0` → muted（R5.9）
    - 每个 badge 文案：`${label} ${formatMoney(delta, 带正负号)}`（复用 `formatMoney`，符号 + 号自行拼接）
    - flex-wrap 网格或单行横排
    - 依赖：1.5（summaryDelta 来源）
    - Requirements: R5.9
    - Verification:
      - 手工构造 delta=0 / >0 / <0 → 三种底色符合规则
      - `formatMoney` 显示 `¥-12,345` / `¥+12,345`；正负号清晰

  - [ ] 5.4 新建 `src/components/finance/DiffItems.tsx`
    - Props：`itemChanges: ItemChange[]`
    - 分组：
      - 「新增」`kind === "added"` → **默认展开**
      - 「变化」`kind === "changed"` → **默认展开**
      - 「已删除」`kind === "removed"` → **默认折叠**，基于 shadcn `<Collapsible>`，**始终渲染该区块**（R6.3）
      - `kind === "unchanged"` **不渲染**（R5.10）
    - 每组内按 `|delta|` 降序排列（R5.11）
    - 每行：`{category 圆点, var(--cat-*) 色} {name}` + `{formatMoney(before)} → {formatMoney(after)}` + 带正负号的 `{delta}`
    - delta 颜色：`>0` cash / `<0` liability（R6.6）
    - 已删除组展开后若为空 → 文案 `此次对比没有已删除项`（R6.3）
    - 依赖：1.5（ItemChange 来源）
    - Requirements: R5.10, R5.11, R6.3, R6.4, R6.5, R6.6
    - Verification (when-then #4)：
      - WHEN 删除一个 item 后进入 `/history` 选「删除前」vs「删除后」 THEN `itemChanges` 中该 item `kind === "removed"`，name 可见，**默认**在「已删除」折叠组内（需点击展开）
      - added / changed 组默认展开，每组按 |delta| 降序
      - 点击「已删除」组 header 可切换折叠 / 展开

  - [ ] 5.5 新建 `src/components/finance/ComparisonPanel.tsx`
    - Props：`snapshots: DailySnapshot[]`、`diff: (dateA, dateB) => SnapshotDiff | null`
    - 两个日期下拉：选项 = `snapshots.map(s => s.date)` **倒序**
    - 默认值：
      - `dateB = snapshots.at(-1).date`
      - `dateA`: 「本月 1 号或之后最接近的 snapshot.date」；若不存在则 `snapshots[0].date`（R5.2）
    - `dateA === dateB` → 禁用对比区域，提示 `请选择两个不同的日期`（R4/R5.4）
    - `diff(dateA, dateB)` 返回 null 时显示相同提示
    - 将非 null 结果的 `summaryDelta` 传给 `DiffSummary`、`itemChanges` 传给 `DiffItems`
    - 依赖：5.3, 5.4, 5.1（在页面内被装配），2.3
    - Requirements: R5.1, R5.2, R5.3, R5.4, R5.5
    - Verification:
      - 首次挂载默认值符合规则
      - 切 dateA=dateB → 禁用 + 提示
      - 正常两天 → Diff 区域渲染

  - [ ] 5.6 在 `history.tsx` 装配 TrendChart + ComparisonPanel + 统一空态
    - `snapshots.length === 0` → 页面主体显示统一文案 `还没有历史数据，明天打开就会看到第一条快照`（R7.3），**不**渲染 TrendChart / ComparisonPanel
    - `snapshots.length === 1` → 渲染 TrendChart（内部空态）+ ComparisonPanel（只有一个可选日期，R7.4）
    - `snapshots.length >= 2` → 正常装配两块
    - 传入 `snapshots / snaps.seriesFor / snaps.diff`
    - 依赖：5.5, 5.2, 4.5
    - Requirements: R7.3, R7.4, R8.6
    - Verification (when-then #6, #7)：
      - snapshots 为空 → 显示统一空态文案
      - snapshots 只 1 条 → TrendChart 空态、ComparisonPanel 可渲染但对比禁用
      - SSR 阶段 `bun run build && bun run preview`，`curl /history` HTML 不抛错

- [ ] 6. 验证与手工回归（不写代码，仅跑命令与 DevTools 操作）
  - [ ] 6.1 构建与静态检查
    - 运行 `bun run lint`（0 error / 0 warning 或符合项目当前基线）
    - 运行 `bun run build`（tsc 严格模式通过 + Vite 产物生成成功）
    - 依赖：5.6
    - Requirements: 覆盖全部
    - Verification:
      - 读取两个命令的完整输出，确认 exit code 0 且无 TypeScript 报错
      - 若有 lint / tsc 报错，回到对应 task 修复后重跑

  - [ ] 6.2 按 design §9.2 跑一遍 7 条手工回归
    - 准备：`bun run dev`（由用户在终端手动启动）
    - 依次完成以下 7 条并记录结果：
      1. **§9.1 #1** 清空 `finance-dashboard-snapshots-v1` → 刷新 → 等 2 秒 → localStorage 出现一条，date 为今日本地日期
      2. **§9.1 #2** 不改动刷新 2 次 → 数组长度保持 1（替换而非追加）
      3. **§9.1 #3** 修改一笔余额 → 2 秒后末尾 snap 被覆盖，`summary.net` 反映新值
      4. **§9.1 #4** 删除一个 item → 进 `/history` → 选删除前 vs 删除后 → 展开「已删除」组可见该条
      5. **§9.1 #5** 手改 `snapshots-v1` 为只含 1 条今日 snap → 刷新 → 首屏变化标签显示 `积累 N 天后可见`，非 NaN
      6. **§9.1 #6** 将 `snapshots-v1` 改成 `[]` → 刷新 → 首屏不报错、所有 sparkline 不渲染、header「历史」按钮可点击
      7. **§9.1 #7** `bun run build && bun run preview` → view-source 首屏 HTML 不抛错；浏览器端 hydrate 后 2 秒正常生成快照
    - 依赖：6.1
    - Requirements: 覆盖 R1 / R2 / R3 / R6 / R7 / R8
    - Verification:
      - 7 条全部人工勾选通过；任何一条失败 → 回到对应 task 排查根因（先复现、后修复，禁止打补丁）

## Notes

- 所有 task 的 Verification 小节基于 design §9.1 when-then 与 §10 Correctness Property；本项目无测试框架（Non-Goal #2），一律人工勾选
- 每个 task 完成后最小仪式：跑 `bun run lint` + `bun run build`，若涉及 UI 再开浏览器触发一次
- 严禁扩大范围：遇到「顺手重构」冲动时停下来对照 design §1 Non-Goals 与下方 Out of Scope 清单
- 所有 UI 文案中文、代码英文；双引号、trailing comma、100 列（Prettier 配置已定）
- SSR 一律用 `typeof window === "undefined"` 守卫（与 `finance-store.ts` 现有风格对齐）

## Out of Scope (YAGNI 守卫，复述 requirements §Non-Goals)

本次迭代**不做**下列事项。执行任何 task 时若发现自己在做这些事情，**立刻停手**并回来核对范围。

1. 引入任何后端或云同步能力（保持零后端、纯 localStorage）
2. 引入 vitest 或任何测试框架（只用 when-then 验收标准作为人工 checklist）
3. 在 `CategorySection` 行级别加 Sparkline（Sparkline 仅用于首屏 5 张汇总卡 + TrendChart，不进分类行）
4. Y 轴自适应单位（万 / 亿）、图表 tooltip、图表缩放
5. 快照清理 / 压缩 / 归档策略（容量上限相关的主动治理）
6. 错误 toast（失败时一律静默降级到空态 + `console.warn`）
7. 手工触发快照按钮（本期**只**有自动生成）
8. 引入 recharts 之外的新图表库（Sparkline 用纯 SVG 手写）
9. 改动 4 大固定分类结构（现金 / 投资 / 冻结 / 负债）
10. 分类占比 / 目标配置（留给下一个 spec：资产配置分析）

此外：不新增任何 npm 依赖；不改动 `finance-dashboard-items-v2` 与 `finance-dashboard-rates-v1` 两个既有 localStorage key；不改动 `useFinance` 与既有导出。

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "3.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3", "1.5"] },
    { "id": 3, "tasks": ["1.4", "1.6"] },
    { "id": 4, "tasks": ["2.1"] },
    { "id": 5, "tasks": ["2.2"] },
    { "id": 6, "tasks": ["2.3"] },
    { "id": 7, "tasks": ["4.1", "5.1", "5.3", "5.4"] },
    { "id": 8, "tasks": ["4.2", "5.2", "5.5"] },
    { "id": 9, "tasks": ["4.3"] },
    { "id": 10, "tasks": ["4.4"] },
    { "id": 11, "tasks": ["4.5"] },
    { "id": 12, "tasks": ["5.6"] },
    { "id": 13, "tasks": ["6.1"] },
    { "id": 14, "tasks": ["6.2"] }
  ]
}
```

# Requirements Document: 历史快照 + 净资产趋势（historical-snapshots）

## Introduction

本 feature 把 My Money Hub 从「静态资产照片」升级为「有时间轴的财富追踪器」。在保持零后端、纯 localStorage、不破坏现有数据契约的前提下，引入每日快照（Daily_Snapshot）、首屏净资产趋势感知（Sparkline + 变化标签）、二级历史页（TrendChart + ComparisonPanel）以及已删除项追溯能力。

需求从 design.md 反推，严格与已定稿的 5 条 Decision（见 design §15）、10 条 Non-Goal（见 design §1）、7 条 when-then 验收（见 design §9.1）、7 条 Correctness Property（见 design §10）对齐。任何偏离上述约束的条目均不进入本文档。

## Glossary

- **Snapshot_Store**: `useSnapshots` hook 以及其在 localStorage key `finance-dashboard-snapshots-v1` 下的持久化层；历史数据的单一来源。
- **Daily_Snapshot**: 单日财务状态记录，字段包含 `date`（本地时区 YYYY-MM-DD）、`capturedAt`（`Date.now()`）、`summary`、`items[]`。
- **Summary**: 聚合指标对象，包含 7 个 SummaryKey 的 CNY 总额（`net` / `cash` / `investment` / `frozen` / `liability` / `usable` / `broad`）。
- **SummaryKey**: 上述 7 个聚合指标的键名集合。
- **Snapshot_Item**: Daily_Snapshot 内的 per-item 快照；包含 `id`、`name`、`category`、`parentId`、`cnyAmount`（仅自身折算，不累加子项）。`name` / `category` / `parentId` 为**冗余存储**，以保证 item 被删除后仍可追溯。
- **Delta**: 变化对象，字段为 `absolute`（CNY，可负）、`percent`（小数，如 0.019 代表 +1.9%）、`baselineDate`（基准快照日期）。
- **Snapshot_Diff**: 两个 Daily_Snapshot 的对比结果，字段为 `summaryDelta: Record<SummaryKey, number>` 与 `itemChanges: ItemChange[]`。
- **ItemChange**: Snapshot_Diff 内的单项变化，`kind` ∈ `"added" | "removed" | "changed" | "unchanged"`。
- **Finance_Store**: 现有 `useFinance` hook（`src/lib/finance-store.ts`），提供 `items` / `rates` / `ready` 以及 CRUD，不被本 feature 改动。
- **Summary_Cards**: 首屏 5 张汇总卡（净资产大卡 + 现金 / 可动用 / 广义 / 负债 4 张小卡），对应 `src/components/finance/SummaryCards.tsx`。
- **Sparkline**: 纯 SVG 手写的迷你折线组件，渲染近 30 天序列，无坐标轴 / 无 tooltip。
- **Trend_Chart**: 二级历史页的 recharts 折线图，支持 7 个 SummaryKey × 5 个时间范围（7D / 30D / 90D / 1Y / 全部）。
- **Comparison_Panel**: 二级历史页的快照对比面板，含两个日期下拉 + Diff_Summary + Diff_Items。
- **Diff_Summary**: Comparison_Panel 中 7 个 SummaryKey delta 的展示区。
- **Diff_Items**: Comparison_Panel 中 item 级变化展示区，按 `kind` 分为「新增」「变化」「已删除」三组；`unchanged` 不渲染。
- **History_Page**: `/history` 二级路由页面，对应 `src/routes/history.tsx`。
- **Debounce_Interval**: Daily_Snapshot 生成 / 覆盖的防抖时长，固定为 2 秒。
- **Local_Date_String**: 形如 `YYYY-MM-DD` 的字符串，基于**本地时区**派生（非 UTC）。

## Non-Goals

本次迭代**不做**下列事项（与 design §1 严格一致）：

1. 不引入任何后端或云同步能力。
2. 不引入 vitest 或任何测试框架；以 when-then 验收标准作为实现 checklist。
3. 不在 `CategorySection` 行级别加 Sparkline（仅首屏 5 张汇总卡 + Trend_Chart）。
4. 不做 Y 轴自适应单位（万 / 亿）、不做 tooltip / 缩放。
5. 不做快照清理 / 压缩 / 归档策略。
6. 不做错误 toast（失败时静默降级到空态）。
7. 不做手动触发快照按钮（仅自动）。
8. 不引入 recharts 之外的新图表库；Sparkline 用纯 SVG 手写。
9. 不改动 4 大固定分类结构。
10. 不做分类占比 / 目标配置（留给下一个 spec：资产配置分析）。

---

## Requirements

### Requirement 1: 每日自动快照

**User Story:** 作为用户，我希望应用每天自动沉淀一条「今日财务快照」，而不需要任何手动操作，这样我只要打开过应用就自然产生历史轨迹。

#### Acceptance Criteria

1. WHILE Finance_Store 的 `ready` 为 `false`, THE Snapshot_Store SHALL NOT 生成或覆盖任何 Daily_Snapshot。
2. WHILE Finance_Store 的 `items.length` 等于 0, THE Snapshot_Store SHALL NOT 生成或覆盖任何 Daily_Snapshot。
3. WHEN Finance_Store 的 `ready` 变为 `true` 且 `items.length > 0` 且当前 `snapshots` 中不存在 `date === 今日 Local_Date_String` 的条目, THE Snapshot_Store SHALL 在 Debounce_Interval 结束后向 `snapshots` 末尾追加一条 Daily_Snapshot，且该条目的 `date` 等于今日 Local_Date_String。
4. WHEN `items` 或 `rates` 发生变化且当前 `snapshots.at(-1).date` 等于今日 Local_Date_String, THE Snapshot_Store SHALL **立即**调度一次「覆盖末尾快照」的动作，且在 Debounce_Interval 结束后才真正执行该动作（决策立即、执行延后）。
5. WHEN `items` 或 `rates` 在 Debounce_Interval 结束前再次发生变化, THE Snapshot_Store SHALL 取消先前已调度但尚未执行的动作，并基于最新状态重新开始一个 Debounce_Interval。
6. THE Snapshot_Store SHALL 保证 `snapshots` 中每个 `date` 至多出现一次（快照唯一性不变量）。
7. THE Snapshot_Store SHALL 保证 `snapshots` 按 `date` 升序排列（升序性不变量）。
8. WHEN 生成一条 Daily_Snapshot, THE Snapshot_Store SHALL 令其 `summary` 等于对当前 `items` 与 `rates` 执行现有 `summarize` 函数所得的结果（Summary 一致性不变量）。
9. WHEN 生成一条 Daily_Snapshot, THE Snapshot_Store SHALL 令 `snapshot.items.length === items.length`，且每个 Snapshot_Item 的 `cnyAmount` 仅反映该 item 自身金额（不累加子项）、`name` / `category` / `parentId` 与捕获时刻的 Item 保持完全一致（Item 粒度保真不变量）。
10. THE Snapshot_Store SHALL 使用本地时区派生 `date`，使得午夜至清晨打开应用时的 `date` 对应**本日**而非 UTC 的昨日。

---

### Requirement 2: 首屏净资产趋势感知

**User Story:** 作为用户，我希望在首屏净资产大卡上一眼看到近 30 天走势以及「本月」「今年」两个口径的变化，这样我不用跳页就能感受财富方向。

#### Acceptance Criteria

1. WHEN `snapshots` 中 `net` 序列长度大于等于 2, THE Summary_Cards SHALL 在净资产大卡内渲染一条基于近 30 天 `net` 序列的 Sparkline。
2. IF `snapshots` 中 `net` 序列长度小于 2, THEN THE Summary_Cards SHALL NOT 渲染净资产大卡的 Sparkline。
3. WHERE 「本月」Delta 与「今年」Delta **均非 null**, THE Summary_Cards SHALL 渲染组合变化标签，格式为 `本月 ±¥<absolute> (±<percent>%) · 今年 ±¥<absolute> (±<percent>%)`（单行）。
4. IF 「本月」Delta 与「今年」Delta **任一为 null**（且 Requirement 7.2 的「积累中」条件不成立）, THEN THE Summary_Cards SHALL NOT 渲染任何变化标签行（不渲染本月单独标签，也不渲染今年单独标签，不占位、不显示 `—`）。
5. WHERE Delta 的 `absolute` 为负, THE Summary_Cards SHALL 使用 `var(--cat-liability)` 颜色渲染该 Delta 的数值部分；WHERE `absolute` 为非负, THE Summary_Cards SHALL 使用 `var(--cat-cash)` 颜色渲染该 Delta 的数值部分。
6. THE Snapshot_Store SHALL 以如下规则选择 `cutoff ∈ {"month", "year"}` 的基准快照：
   - WHEN 存在 `date === 基准日` 的快照, THE Snapshot_Store SHALL 选该条作为基准；
   - IF 不存在 `date === 基准日` 的快照, THEN THE Snapshot_Store SHALL 选 `date < 基准日` 中 `date` 最大的快照作为基准；
   - IF 所有快照的 `date >= 基准日`, THEN THE Snapshot_Store SHALL 选 `snapshots[0]` 作为基准。
     基准日：`cutoff === "month"` 为当月 1 号；`cutoff === "year"` 为当年 1 月 1 号。
7. IF 选中的基准快照与 latest 快照是同一条, THEN THE Snapshot_Store SHALL 返回 `null`。
8. IF 基准快照的 `summary[key]` 为 0, THEN THE Snapshot_Store SHALL 令返回 Delta 的 `percent` 为 0（避免除零）。
9. THE Snapshot_Store SHALL 令返回 Delta 的 `absolute` 等于 `latest.summary.net - baseline.summary.net`，`baselineDate` 等于基准快照的 `date`。

---

### Requirement 3: 各分类汇总卡 Sparkline

**User Story:** 作为用户，我希望现金、可动用、广义、负债 4 张小卡也各自挂一条近 30 天 sparkline，这样我能一眼看到每个维度的走势。

#### Acceptance Criteria

1. WHEN 任一 SummaryKey（`cash` / `usable` / `broad` / `liability`）的近 30 天序列长度大于等于 2, THE Summary_Cards SHALL 在对应小卡右下角渲染一条 Sparkline。
2. IF 某 SummaryKey 的近 30 天序列长度小于 2, THEN THE Summary_Cards SHALL NOT 渲染该小卡的 Sparkline。
3. THE Summary_Cards SHALL 让每张小卡 Sparkline 的描边颜色跟随该卡的分类色（`cash` → `var(--cat-cash)` 等）。
4. THE Sparkline SHALL 将输入 `number[]` 归一化到 `[0, height]` 区间，并保证数值越大 y 坐标越靠上（视觉上线条向上代表增长）。
5. WHEN 输入 `number[]` 中 `min === max`, THE Sparkline SHALL 将所有点映射到 `y = height / 2` 的水平中线。
6. IF 输入 `number[]` 长度小于 2, THEN THE Sparkline SHALL 返回 `null` 而不渲染任何 SVG 节点。
7. THE Sparkline SHALL 输出 `aria-hidden="true"` 的 SVG 元素（纯装饰，不参与无障碍树）。

---

### Requirement 4: 历史趋势页折线图

**User Story:** 作为用户，我希望通过首屏「历史」按钮进入二级页 `/history`，在一张大折线图上按指标和时间范围查看净资产及各分类的历史曲线，这样我能做中长期复盘。

#### Acceptance Criteria

1. THE Index_Page SHALL 在 header 右侧提供一个「历史」按钮（`lucide-react` 的 `History` 图标）并链接到 `/history`。
2. WHEN 用户点击「历史」按钮, THE Router SHALL 导航到 `/history` 并渲染 History_Page。
3. THE History_Page SHALL 提供指标下拉选择器，可选值覆盖全部 7 个 SummaryKey（`net` / `cash` / `investment` / `frozen` / `liability` / `usable` / `broad`），对应中文标签「净资产 / 现金 / 投资 / 冻结 / 负债 / 可动用 / 广义」。
4. THE History_Page SHALL 提供时间范围切换组，可选值为 `7d` / `30d` / `90d` / `1y` / `all`，对应中文标签「7 天 / 30 天 / 90 天 / 1 年 / 全部」。
5. WHEN 用户选定指标 `key` 与时间范围 `range`, THE Trend_Chart SHALL 使用 `Snapshot_Store.seriesFor(key, range)` 返回的 `Point[]` 作为数据源绘制折线。
6. THE Snapshot_Store SHALL 在 `seriesFor(snapshots, key, range)` 中按升序返回 `{ date, value }[]`，其中 `value = snapshot.summary[key]`。
7. WHERE `range ∈ {"7d", "30d", "90d", "1y"}`, THE Snapshot_Store SHALL 在 `seriesFor` 中仅保留 `date >= 今日 - 窗口天数` 的点；窗口天数分别为 7 / 30 / 90 / 365。
8. WHERE `range === "all"`, THE Snapshot_Store SHALL 在 `seriesFor` 中返回全部快照对应的点。
9. IF `snapshots.length < 2`, THEN THE Trend_Chart SHALL 不绘制折线并显示中文空态文案「数据至少需要 2 天才能绘制趋势，明天再来吧」。
10. THE Trend_Chart SHALL 使用 recharts 的 `LineChart` 渲染；线条描边颜色跟随所选 SummaryKey 对应的分类 CSS 变量。

---

### Requirement 5: 任意两天快照对比

**User Story:** 作为用户，我希望在历史页选择任意两个有快照的日期，查看两天之间聚合口径与逐项金额的变化，这样我可以复盘某段时间具体发生了什么。

#### Acceptance Criteria

1. THE Comparison_Panel SHALL 提供两个日期下拉 `dateA` 与 `dateB`，选项集合等于 `snapshots.map(s => s.date)` 并按日期倒序排列。
2. WHEN Comparison_Panel 首次挂载且 `snapshots.length >= 2`, THE Comparison_Panel SHALL 将 `dateB` 默认选为 `snapshots.at(-1).date`，将 `dateA` 默认选为「本月 1 号或之后最接近的 `snapshot.date`」；IF 不存在该候选 THEN THE Comparison_Panel SHALL 将 `dateA` 默认选为 `snapshots[0].date`。
3. WHEN 用户选定 `dateA` 与 `dateB`, THE Comparison_Panel SHALL 调用 `Snapshot_Store.diff(dateA, dateB)` 并将结果分别传递给 Diff_Summary 与 Diff_Items。
4. IF `dateA === dateB`, THEN THE Snapshot_Store SHALL 令 `diff(dateA, dateB)` 返回 `null`, AND THE Comparison_Panel SHALL 显示中文提示「请选择两个不同的日期」。
5. IF `dateA` 或 `dateB` 不存在对应快照, THEN THE Snapshot_Store SHALL 令 `diff(dateA, dateB)` 返回 `null`。
6. THE Snapshot_Store SHALL 在 `diff` 返回的 Snapshot_Diff 中，使 `summaryDelta[k] === b.summary[k] - a.summary[k]` 对每个 SummaryKey 成立。
7. THE Snapshot_Store SHALL 在 `diff` 返回的 Snapshot_Diff 中按 `id` 配对两侧 Snapshot_Item，并按如下规则分类：
   - IF `id` 在 `a` 存在且在 `b` 不存在, THEN THE ItemChange SHALL `kind === "removed"`、`before === a.cnyAmount`、`after === 0`、`delta === -before`；
   - IF `id` 在 `a` 不存在且在 `b` 存在, THEN THE ItemChange SHALL `kind === "added"`、`before === 0`、`after === b.cnyAmount`、`delta === after`；
   - WHERE `id` 两侧都存在且 `cnyAmount` 不等, THE ItemChange SHALL `kind === "changed"`、`delta === after - before`；
   - WHERE `id` 两侧都存在且 `cnyAmount` 相等, THE ItemChange SHALL `kind === "unchanged"`。
8. THE Snapshot_Store SHALL 在 ItemChange 中将 `name` / `category` 取自 `b` 的 Snapshot_Item；IF `b` 中无该 `id`, THEN THE Snapshot_Store SHALL 取自 `a` 的 Snapshot_Item（以展示「最近的名字」）。
9. THE Diff_Summary SHALL 渲染 7 个 SummaryKey 各自的 delta 徽标，`delta > 0` 使用 `var(--cat-cash)` 着色，`delta < 0` 使用 `var(--cat-liability)` 着色，`delta === 0` 使用 muted 色。
10. THE Diff_Items SHALL 按 `kind` 分三组渲染：「新增」(`added`)、「变化」(`changed`)、「已删除」(`removed`)；`unchanged` 的 ItemChange 一律不渲染。
11. THE Diff_Items SHALL 在每组内按 `|delta|` 降序排列。
12. THE Snapshot_Diff SHALL 满足对称性：`diffSnapshots(a, b).summaryDelta[k] === -diffSnapshots(b, a).summaryDelta[k]`。

---

### Requirement 6: 已删除项可追溯

**User Story:** 作为用户，我希望在快照对比中看到已经被我删除的 item 的历史变化，但这些信息默认不要打扰我，需要时才展开，这样既保留审计价值又不污染主视线。

#### Acceptance Criteria

1. THE Snapshot_Item SHALL 冗余存储 `name`、`category`、`parentId`，使得即使原 Item 已被从 Finance_Store 删除，历史 Daily_Snapshot 仍可独立还原出其展示信息。
2. WHEN Finance_Store 的 Item 被删除, THE Snapshot_Store SHALL NOT 对历史 Daily_Snapshot 中的对应 Snapshot_Item 做任何清理或修改。
3. THE Diff_Items SHALL **始终渲染**「已删除」折叠组区块（基于 shadcn `Collapsible`），即使该组内没有任何 `kind === "removed"` 的 ItemChange；区块默认处于**折叠**状态，且展开后若为空则显示中文文案「此次对比没有已删除项」。
4. THE Diff_Items SHALL 将 `kind === "added"` 与 `kind === "changed"` 的 ItemChange 对应的组**默认展开**。
5. WHEN 用户点击「已删除」组的展开控件, THE Diff_Items SHALL 切换该组到展开状态并渲染其中的每条 `kind === "removed"` 的 ItemChange；再次点击可切换回折叠状态。
6. THE Diff_Items SHALL 为每条 ItemChange 渲染 `name`、分类圆点（基于 `category` 对应的 `var(--cat-*)` 色）、`before → after`、带正负号的 `delta`。

---

### Requirement 7: 空态与降级友好

**User Story:** 作为用户，在我还没有积累足够历史、或者 localStorage 不可读的时候，我希望应用显示「积累中」之类友好提示而不是空白或报错，这样我对产品可以一直保持信任。

#### Acceptance Criteria

1. IF `snapshots.length === 0`, THEN THE Summary_Cards SHALL NOT 渲染任何 Sparkline, AND THE Summary_Cards SHALL NOT 渲染任何变化标签行。
2. WHEN `snapshots.length` 小于 2 且 `Snapshot_Store.deltaSince(cutoff)` 返回 null, THE Summary_Cards SHALL 在变化标签位置显示中文文案「积累 N 天后可见」，其中 `N = max(1, 2 - snapshots.length)`。
3. IF `snapshots.length === 0`, THEN THE History_Page SHALL 显示中文统一空态文案「还没有历史数据，明天打开就会看到第一条快照」，并不渲染 Trend_Chart 与 Comparison_Panel 的交互元素。
4. IF `snapshots.length === 1`, THEN THE Trend_Chart SHALL 显示中文空态文案「数据至少需要 2 天才能绘制趋势，明天再来吧」, AND THE Comparison_Panel SHALL 允许渲染但禁用对比（仅一个可选日期）。
5. IF 读取 `finance-dashboard-snapshots-v1` 时 `JSON.parse` 抛出异常, THEN THE Snapshot_Store SHALL 将 `snapshots` 视为 `[]` 并继续正常工作，且不抛出异常、不显示 toast（静默降级）。
6. IF 向 `finance-dashboard-snapshots-v1` 写入时抛出 `QuotaExceededError` 或任何异常, THEN THE Snapshot_Store SHALL 捕获异常，不显示 toast，仅 `console.warn`（静默降级）。
7. THE Snapshot_Store SHALL 保证 `snapshots === []` 时所有 selector（`latest` / `sparklineFor` / `deltaSince` / `seriesFor` / `diff`）返回空值或 `null`，绝不抛出异常（空数据安全性不变量）。
8. THE Index_Page SHALL 在 `snapshots === []` 时仍然可用，且 header 的「历史」按钮可点击并正常跳转到 `/history`。

---

### Requirement 8: SSR 安全

**User Story:** 作为在 Cloudflare Workers 上运行 SSR 的运维者，我希望 historical-snapshots 的所有代码路径在服务端渲染时不访问浏览器 API，也不抛异常，这样用户首字节可以正常到达浏览器。

#### Acceptance Criteria

1. WHILE `typeof window === "undefined"`, THE Snapshot_Store SHALL NOT 访问 `localStorage`、`window`、`document` 或任何浏览器 API。
2. WHILE `typeof window === "undefined"`, THE Snapshot_Store SHALL 返回 `snapshots: []` 且 `latest: null`。
3. WHILE `typeof window === "undefined"`, THE Snapshot_Store SHALL 让 `sparklineFor` / `seriesFor` 返回空数组，`deltaSince` / `diff` 返回 `null`。
4. WHEN 浏览器端 hydrate 完成（`window` 可用）, THE Snapshot_Store SHALL 在 mount 时的 `useEffect` 内读取 `localStorage` 并根据 Requirement 1 的规则启动防抖副作用。
5. WHEN SSR 阶段 Sparkline 收到 `data.length < 2` 或空数组, THE Sparkline SHALL 返回 `null`（不渲染任何 SVG）。
6. THE History_Page SHALL 在 SSR 阶段渲染且不抛出异常，即便其无法访问 `snapshots`（此阶段依据 Requirement 7.3 表现为空态文案）。

---

### Requirement 9: 零迁移与数据契约兼容

**User Story:** 作为已有数据的老用户，我希望新版本不破坏我已有的 `finance-dashboard-items-v2` 与 `finance-dashboard-rates-v1`，也不要求我做任何数据迁移，这样我升级后能继续无痛使用。

#### Acceptance Criteria

1. THE Snapshot_Store SHALL 将所有历史数据存放于**新** localStorage key `finance-dashboard-snapshots-v1`，且不读取、不写入 `finance-dashboard-items-v2` 或 `finance-dashboard-rates-v1`。
2. THE Feature SHALL NOT 修改 Finance_Store 中既有的任何导出（类型、函数、hook），仅在 `src/lib/finance-store.ts` 末尾新增 Snapshot 相关类型、纯函数与 `useSnapshots` hook。
3. IF 首次启动时 `finance-dashboard-snapshots-v1` 不存在, 或该 key 存在且其解析结果为空数组 `[]`, THEN THE Snapshot_Store SHALL 将 `snapshots` 视为 `[]` 且不执行任何迁移逻辑。
4. THE Feature SHALL NOT 引入新的 npm 依赖，仅复用既有的 `recharts`、`lucide-react`、`@tanstack/react-router`、shadcn/ui 组件。
5. THE Feature SHALL NOT 改动固定的 4 大分类结构（现金 / 投资 / 冻结 / 负债）。

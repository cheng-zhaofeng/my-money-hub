# Requirements Document: 赛道地图（Sector Watch）

## Introduction

「赛道地图」是 My Money Hub 内一个全新的、与现有「资金看板」**完全独立**的关注列表模块。它聚焦于美股 watchlist 的**赛道分组 + 4 档热度可视化**,**不涉及**金额、币种、持仓数量,与资金看板的数据模型零耦合。两个模块通过 shadcn `Tabs` 在同一个 `/` 路由顶部切换,默认 Tab 为「资金看板」。

赛道地图的核心心智是「我关注哪些公司在哪个赛道、有多火」:用户维护一份**全局唯一**的股票池(`stocks`),每只股票挂在唯一的赛道(`sectorId`)下,标注一个 4 档热度(`hot` / `high` / `mid` / `base`)。「分组」(`Group`)是对股票池的**过滤器视图**,不是独立 watchlist —— 改一只股票的属性,所有分组同步;删除股票,所有分组的 `tickerIds` 自动剔除。

整体严格遵循 product-roadmap §5 决策原则:**零后端**(纯 localStorage)、**SSR-safe**、**不破坏一眼看懂净资产**(资金看板默认 Tab,内容零侵入)、**数据模型向后兼容**(独立 KEY `sector-watch-v1`)、**复用现有栈**(`react-hook-form` + `zod` + shadcn + `sonner`)。

## Glossary

- **Sector_Watch**: 本特性涉及的整体模块,与「资金看板」并列为同一 `/` 路由下的两个 Tab。
- **Sector_Watch_View**: 模块根容器组件 `<SectorWatchView>`,唯一调用 `useSectorWatch()` 的位置。
- **Use_Sector_Watch**: 数据层 hook `useSectorWatch()`,封装 load / save / seed / CRUD / 不变量校验,返回 `{ state, ready, addStock, ..., setActiveGroup }`。
- **Sector_Watch_State**: 内存状态 `{ sectors: Sector[], stocks: Stock[], groups: Group[], activeGroupId: string }`,持久化到 localStorage key `sector-watch-v1`。
- **Sector**: 赛道实体 `{ id, name, order, builtin? }`。`builtin` 仅作预置标识,不锁定改名/删除(唯一受锁的 builtin 资源是 `Group_All`)。
- **Stock**: 股票实体 `{ id, ticker, name?, sectorId, heat, note?, updatedAt }`。`note` 数据保留但 MVP 不暴露 UI。
- **Group**: 分组(过滤器视图)实体 `{ id, name, tickerIds, builtin? }`。
- **Group_All**: 保留 ID 为 `"all"`、`builtin: true` 的 builtin 分组,代表「不过滤」。
- **Heat**: 热度枚举 `"hot" | "high" | "mid" | "base"`,对应 4 档视觉(火热红 / 高橙 / 中黄 / 普通透明)。
- **Heat_Rank**: 排序权重表 `{ hot: 3, high: 2, mid: 1, base: 0 }`,用于 chip 排序。
- **Stock_Chip**: 单只股票的可视化标签 `<StockChip>`,带热度色 + 公司名 popover + 点击编辑入口。
- **Group_Bar**: 顶部分组切换条 `<GroupBar>`,横向 chip 列表 + 「+ 新建分组」按钮。
- **Sector_Block**: 单个赛道的渲染块 `<SectorBlock>`,含赛道名 + chip 网格 + 空赛道 `[+ 添加股票]` 占位。
- **Stock_Edit_Dialog**: 新增 / 编辑 / 删除单只股票的统一 Dialog `<StockEditDialog>`。
- **Sector_Edit_Dialog**: 管理所有赛道的 Dialog `<SectorEditDialog>`,含改名 / 上下移 / 新建 / 删除(级联策略)。
- **Group_Edit_Dialog**: 新建 / 编辑 / 删除分组的 Dialog `<GroupEditDialog>`,含勾选 ticker 子集。
- **Heat_Style_Tokens**: 4 个 oklch CSS 变量 `--heat-hot` / `--heat-high` / `--heat-mid` / `--heat-base`,定义于 `src/styles.css`,明暗模式各一份。
- **Remove_Sector_Plan**: 删除赛道的策略对象,三选一:`{ strategy: "delete-empty" }` / `{ strategy: "move", targetSectorId }` / `{ strategy: "cascade" }`。
- **Visible_Stock_Ids**: 派生数据,当前激活分组下可见的 stock id 集合(`activeGroupId === "all"` 时为全集)。
- **Grouped_By_Sector**: 派生数据,把 `Visible_Stock_Ids` 对应的 stocks 按 `sectorId` 分桶并按 `Heat_Rank` 降序、ticker 字典序升序排序的 `Map<sectorId, Stock[]>`。
- **Storage_Key**: localStorage 持久化键名,固定为字符串 `"sector-watch-v1"`。

## Requirements

### Requirement 1: 路由 Tabs 改造与「资金看板」零侵入

**User Story:** 作为现有用户,我希望升级后打开应用首屏看到的还是熟悉的「资金看板」,而新模块只在我主动切换 Tab 后才出现,以便我已有的使用习惯不被破坏。

#### Acceptance Criteria

1. THE Sector_Watch SHALL 在 `src/routes/index.tsx` 顶部插入 shadcn `Tabs` 组件,`TabsList` 包含且仅包含两个 `TabsTrigger`:`value="finance"` 显示文案「资金看板」,`value="sectors"` 显示文案「赛道地图」。
2. THE Sector_Watch SHALL 将 `Tabs` 的 `defaultValue` 设为 `"finance"`,确保首次访问时默认呈现资金看板内容。
3. THE Sector_Watch SHALL 将现有 `<SummaryCards>`、`<CategorySection>`、`<AllocationSection>`、`<AllItemsSection>` 以及它们之间的容器 `<div>` 完整迁入 `<TabsContent value="finance">`,**不**修改任何子组件的 import、props、业务逻辑或样式。
4. THE Sector_Watch SHALL 在 `<TabsContent value="sectors">` 内挂载 `<SectorWatchView />`(零参挂载)。
5. WHEN 用户在两个 Tab 之间切换,THE Sector_Watch SHALL 保持两侧 Tab 的内部状态不丢失(例如 `<SectorWatchView>` 内已选中的分组、`<CategorySection>` 内已展开的子项目)。
6. THE Sector_Watch SHALL 不修改 `index.tsx` 中 header(标题、汇率/导出/历史/预览按钮)、footer(汇率与项目计数)、`<Toaster>`、`ready` 守卫的位置与逻辑。
7. THE Sector_Watch SHALL 不向 `useFinance` / `useSnapshots` / `finance-store.ts` 增加任何 import、字段、参数或调用。
8. THE Sector_Watch SHALL 在 `<TabsContent value="sectors">` 显示前不触发 `useSectorWatch` 的副作用(`load` / `seed`),具体由 React 的 `Tabs` 默认 unmount-on-inactive 行为或显式条件渲染保证;一旦用户首次切换到「赛道地图」Tab,`useSectorWatch` SHALL mount 并执行首次加载 + seed 逻辑(若需要)。

### Requirement 2: 数据模型与持久化

**User Story:** 作为用户,我希望我录入的赛道与股票数据跨刷新保留、跨升级兼容,并且不会污染或被资金看板的数据污染,以便两个模块完全独立。

#### Acceptance Criteria

1. THE Use_Sector_Watch SHALL 使用 localStorage key `"sector-watch-v1"` 序列化整个 Sector_Watch_State(结构定义见 §Glossary 的 `Sector_Watch_State` 条目以及下文 AC 2.2~2.4 字段约束)为单一 JSON 对象,**不**与 `finance-dashboard-items-v2` / `finance-dashboard-rates-v1` / `finance-dashboard-snapshots-v1` 等任何资金看板 KEY 交叉读写。
2. THE Sector SHALL 包含字段 `id: string`(crypto.randomUUID)、`name: string`、`order: number`、`builtin?: boolean`,字段名一字不改。
3. THE Stock SHALL 包含字段 `id: string`、`ticker: string`(大写、trim 后非空)、`name?: string`、`sectorId: string`、`heat: Heat`、`note?: string`、`updatedAt: number`,字段名一字不改。
4. THE Group SHALL 包含字段 `id: string`、`name: string`、`tickerIds: string[]`、`builtin?: boolean`,字段名一字不改。
5. WHEN `typeof window === "undefined"`(SSR / Node 环境),THE Use_Sector_Watch SHALL 在 `load` / `save` / `seed` 路径上守卫不访问 `localStorage`,且 `import` 时不抛任何异常。
6. WHEN 用户首次进入「赛道地图」Tab 且 `localStorage.getItem("sector-watch-v1")` 返回 `null`,THE Use_Sector_Watch SHALL 调用 `seed()` 生成预置数据并写入 localStorage。
7. WHEN 读取 localStorage 时 `JSON.parse` 抛错或解析后结构无法被 `migrate()` 修复,THE Use_Sector_Watch SHALL 静默 fallback 到 `seed()`(覆盖损坏数据),`console.warn` 记录原因,**不**显示 toast。
8. WHEN 写入 localStorage 抛出 `QuotaExceededError` 或其他异常,THE Use_Sector_Watch SHALL `console.warn` 记录原因并通过 sonner toast 显示文案「赛道地图保存失败」(参考 `useSnapshots` 实现风格);内存 state SHALL 仍然完成更新。
9. THE Use_Sector_Watch SHALL 在每次成功 `save` 之前执行 `assertInvariants(state)` 校验 INV-1 / INV-2 / INV-7;若 INV-4 不满足则**自愈式**重置 `state.activeGroupId = "all"`。
10. WHEN `Use_Sector_Watch` 加载到的 `stocks[*].sectorId` 不在当前 `sectors` 中,THE Use_Sector_Watch SHALL 通过 `migrate()` 将该 stock 迁到 `sectors[0]`(若 sectors 为空则丢弃该 stock)。
11. WHEN `Use_Sector_Watch` 加载到的 `groups[*].tickerIds` 中含失效 stock id,THE Use_Sector_Watch SHALL **不**在 load 阶段写回清理(避免破坏性写),改为在 `Visible_Stock_Ids` 计算时过滤(INV-3 自愈式)。

### Requirement 3: 不变量(Invariants)

**User Story:** 作为开发者维护本模块,我希望整个数据层有一套清晰、可断言的契约,以便任何 CRUD 路径都不会写出非法数据,并能在未来引入测试时直接转成属性测试。

#### Acceptance Criteria

1. **INV-1 (Ticker 大小写无关唯一)**: FOR ALL `i ≠ j` in `state.stocks`, THE Sector_Watch SHALL 保证 `stocks[i].ticker.toUpperCase() ≠ stocks[j].ticker.toUpperCase()`。
2. **INV-2 (Sector 引用完整)**: FOR ALL `s ∈ state.stocks`, THE Sector_Watch SHALL 保证存在 `sec ∈ state.sectors` 满足 `sec.id === s.sectorId`。
3. **INV-3 (Group ticker 引用自愈)**: FOR ALL `id ∈ Visible_Stock_Ids`(派生层), THE Sector_Watch SHALL 保证存在 `s ∈ state.stocks` 满足 `s.id === id`,即派生层过滤掉所有 group 中的悬空 id。
4. **INV-4 (activeGroupId 命中)**: THE Sector_Watch SHALL 保证 `state.groups.some(g => g.id === state.activeGroupId)`;若不满足则在 `assertInvariants` 自愈式回退 `activeGroupId = "all"`。
5. **INV-5 (删除 stock 级联 group)**: WHEN `removeStock(state, id)` 完成, THE Sector_Watch SHALL 保证 `state.groups.every(g => g.tickerIds.every(tid => tid !== id))`。
6. **INV-6 (删除 sector 必选策略)**: WHEN `removeSector(state, id, plan)` 被调用且该赛道下存在至少一只 stock, THE Sector_Watch SHALL 仅接受 `plan.strategy ∈ {"move", "cascade"}`;若 `plan.strategy === "delete-empty"` 则返回 `{ ok: false, error }` 不修改 state。
7. **INV-7 (Group_All 不可改名/删除)**: THE Sector_Watch SHALL 始终保持存在唯一 group 满足 `id === "all"` ∧ `builtin === true` ∧ `name === "全部"`,且 `removeGroup("all")` / `updateGroup("all", patch)` SHALL 成为 no-op(可选返回错误);UI 层禁用其改名/删除控件。
8. **INV-8 (Ticker 自动规范化)**: FOR ALL 写入路径(`addStock` / `updateStock`),THE Sector_Watch SHALL 保证写入 store 的 `stock.ticker === input.ticker.trim().toUpperCase()`。
9. **PROP-Heat-Order (派生层热度降序)**: FOR ALL `bucket = Grouped_By_Sector.get(sectorId)`,THE Sector_Watch SHALL 保证 `∀ i < j: HEAT_RANK[bucket[i].heat] ≥ HEAT_RANK[bucket[j].heat]`。
10. **PROP-Ticker-Tiebreak (同档内 ticker 升序)**: FOR ALL `bucket = Grouped_By_Sector.get(sectorId)`,WHEN `bucket[i].heat === bucket[j].heat ∧ i < j`,THE Sector_Watch SHALL 保证 `bucket[i].ticker.localeCompare(bucket[j].ticker, undefined, { sensitivity: "variant" }) ≤ 0`(大小写敏感,A-Z 在 a-z 之前;由于 INV-8 强制 ticker 大写规范化,日常数据下结果与单纯 ASCII 升序等价)。
11. **PROP-Sort-Lexicographic-Precedence (热度优先于 ticker)**: FOR ALL `bucket = Grouped_By_Sector.get(sectorId)`,FOR ALL `i < j`,IF `HEAT_RANK[bucket[i].heat] > HEAT_RANK[bucket[j].heat]` THEN ticker 字典序在该对元素上的关系**不影响**最终顺序;ticker 升序仅作为同档(`HEAT_RANK[bucket[i].heat] === HEAT_RANK[bucket[j].heat]`)时的次序裁决。

### Requirement 4: 4 档热度视觉系统

**User Story:** 作为用户,我希望一眼看出哪些公司是「火热」、哪些只是「关注」,通过颜色和火焰图标快速分辨。

#### Acceptance Criteria

1. THE Sector_Watch SHALL 在 `src/styles.css` 中新增 4 个 oklch CSS 变量,**明暗模式各一份**,值如下:
   - `:root` { `--heat-hot: oklch(0.62 0.22 25)`; `--heat-high: oklch(0.72 0.18 50)`; `--heat-mid: oklch(0.85 0.15 95)`; `--heat-base: var(--border)` }
   - `.dark` { `--heat-hot: oklch(0.55 0.22 25)`; `--heat-high: oklch(0.62 0.18 50)`; `--heat-mid: oklch(0.72 0.15 95)`; `--heat-base: var(--border)` }
2. WHEN 渲染 `Stock_Chip` 且 `stock.heat === "hot"`,THE Sector_Watch SHALL 应用背景色 `var(--heat-hot)`、文字色白(`#fff`)、无边框,并在文本左侧渲染 `lucide-react` 的 `Flame` 图标。
3. WHEN 渲染 `Stock_Chip` 且 `stock.heat === "high"`,THE Sector_Watch SHALL 应用背景色 `var(--heat-high)`、文字色白(`#fff`)、无边框,且**不**渲染额外图标。
4. WHEN 渲染 `Stock_Chip` 且 `stock.heat === "mid"`,THE Sector_Watch SHALL 应用背景色 `var(--heat-mid)`、文字色 `var(--foreground)`(深灰)、无边框,且**不**渲染额外图标。
5. WHEN 渲染 `Stock_Chip` 且 `stock.heat === "base"`,THE Sector_Watch SHALL 应用背景色 `transparent`、文字色 `var(--muted-foreground)`、边框 `1px solid var(--border)`,且**不**渲染额外图标。
6. WHEN 用户切换暗色模式(`html` 上 `dark` class 切换),THE Sector_Watch SHALL 自动应用 `.dark` 下的 `--heat-*` 值,无需 JS 介入。
7. WHEN `Stock_Edit_Dialog` 渲染热度选择器,THE Sector_Watch SHALL 渲染 4 个**色块按钮**,每个按钮的背景色与对应 `Heat` 的 chip 配色一致(便于 WYSIWYG 选择)。

### Requirement 5: 渲染顺序与派生数据

**User Story:** 作为用户,我希望看到的赛道顺序固定、最热的股票永远在前,这样长期使用时视觉位置稳定。

#### Acceptance Criteria

1. THE Sector_Watch_View SHALL 通过 `useMemo` 派生 `Visible_Stock_Ids`:WHEN `state.activeGroupId === "all"` 返回 `state.stocks.map(s => s.id)`;ELSE 返回 `state.groups.find(g => g.id === state.activeGroupId)?.tickerIds.filter(id => state.stocks.some(s => s.id === id)) ?? []`。
2. THE Sector_Watch_View SHALL 通过 `useMemo` 派生 `Grouped_By_Sector`:把 `Visible_Stock_Ids` 对应的 stocks 按 `sectorId` 分桶,每桶按 `(a, b) => HEAT_RANK[b.heat] - HEAT_RANK[a.heat] || a.ticker.localeCompare(b.ticker)` 排序。
3. THE Sector_Watch_View SHALL 渲染 `state.sectors.sort((a, b) => a.order - b.order)` 后的列表,每个赛道一个 `<SectorBlock>`。
4. WHEN 某个赛道在当前过滤下没有可见 stock,THE Sector_Block SHALL 仍渲染赛道标题 + 显示 `[+ 添加股票]` 占位按钮(点击打开 `Stock_Edit_Dialog` 预填该 sectorId)。
5. THE Sector_Watch_View SHALL 在 `state.activeGroupId` / `state.stocks` / `state.groups` 任一变化时重算上述派生数据,且在不变化时**不**重算(`useMemo` 依赖正确)。

### Requirement 6: 股票 CRUD

**User Story:** 作为用户,我希望能新增、编辑、删除我关注的股票,操作简洁、校验明确,且不会因我的疏忽产生重复或孤儿数据。

#### Acceptance Criteria

1. WHEN 用户点击工具栏「+ 新增股票」或某个 `Sector_Block` 的 `[+ 添加股票]` 按钮,THE Sector_Watch SHALL 打开 `Stock_Edit_Dialog`(`mode="create"`,后者预填 `sectorId`)。
2. WHEN 用户点击 `Stock_Chip`,THE Sector_Watch SHALL 打开 `Stock_Edit_Dialog`(`mode="edit"`,prefilled 该股票字段)。
3. THE Stock_Edit_Dialog SHALL 包含字段:Ticker(必填,自动 `.trim().toUpperCase()`)、公司名(选填)、赛道下拉(从 `state.sectors` 拉,含「+ 新建赛道」inline 选项)、热度(4 个色块按钮单选)。
4. THE Stock_Edit_Dialog SHALL 使用 `react-hook-form` + `zod` 校验:`ticker` 非空 且大小写无关下不与现有 stocks 重复(INV-1);`sectorId` 必须存在于 `state.sectors`(INV-2);`heat` 是 `Heat` 枚举之一。
5. WHEN 校验失败,THE Stock_Edit_Dialog SHALL 在顶部以 `<Alert variant="destructive">` 显示具体错误文案,**不**关闭 Dialog,**不**调用 store,**不**弹 toast。
6. WHEN 用户在赛道下拉中选择「+ 新建赛道」inline 选项并输入赛道名,THE Sector_Watch SHALL 通过 `addSector(name)` 创建新赛道,新赛道 `order = max(existing.order) + 1`、`builtin = undefined`,然后将该新 sectorId 自动设为表单当前选择。
7. WHEN 用户提交合法 `mode="create"` 表单,THE Use_Sector_Watch SHALL 通过 `addStock(input)` 写入 `state.stocks`,且**不**自动加入任何自定义 group 的 `tickerIds`(过滤器视图独立性)。
8. WHEN 用户提交合法 `mode="edit"` 表单,THE Use_Sector_Watch SHALL 通过 `updateStock(id, patch)` 更新该 stock,`updatedAt = Date.now()`;ticker 大小写规范化、唯一性、sectorId 完整性同 INV-1 / INV-2 / INV-8。
9. WHEN 用户在 `mode="edit"` 下点击底部红色「删除股票」按钮,THE Stock_Edit_Dialog SHALL 弹出 `<AlertDialog>` 二次确认;确认后 THE Use_Sector_Watch SHALL 通过 `removeStock(id)` 删除该股票并触发 INV-5 级联(从所有 group 的 tickerIds 剔除该 id)。
10. THE Stock_Edit_Dialog SHALL 在 hover/长按 `Stock_Chip` 路径之外,作为唯一的股票编辑入口(MVP 不提供右键菜单或拖拽编辑)。

### Requirement 7: 赛道 CRUD 与级联策略

**User Story:** 作为用户,我希望管理我关心的赛道集合,能改名、调顺序、删除空赛道;删除有股票的赛道时系统必须问清我是要把股票挪走还是连同删除,避免数据丢失意外。

#### Acceptance Criteria

1. WHEN 用户点击工具栏「管理赛道」按钮,THE Sector_Watch SHALL 打开 `Sector_Edit_Dialog`,列出 `state.sectors` 的全部赛道(按 `order asc` 排列)。
2. THE Sector_Edit_Dialog SHALL 在每行显示赛道名(可改)、builtin 标识(若 `sector.builtin === true`)、上下移按钮、删除按钮。
3. WHEN 用户提交赛道改名(`updateSector(id, { name })`),THE Use_Sector_Watch SHALL 校验 `name.trim().length > 0` 与长度 ≤ 64,失败时不写 store 并在 dialog 内显示错误提示。
4. WHEN 用户点击赛道行的 `↑` 或 `↓` 按钮,THE Use_Sector_Watch SHALL 通过 `moveSector(id, dir)` 与相邻赛道交换 `order` 字段;首行 `↑` 与末行 `↓` 不执行任何操作(按钮 disabled 或 no-op 任选其一)。
5. WHEN 用户在底部「+ 新建赛道」inline 输入框输入名称并回车,THE Use_Sector_Watch SHALL 通过 `addSector(name)` 创建新赛道,`order = max(existing.order) + 1`、`builtin = undefined`。
6. WHEN 用户点击赛道行的删除按钮,THE Sector_Edit_Dialog SHALL 检查该赛道下是否有 stock:
   - WHEN 该赛道下**没有** stock,THE Sector_Edit_Dialog SHALL 直接调用 `removeSector(id, { strategy: "delete-empty" })`(可二次确认,UI 选择)
   - WHEN 该赛道下**有** stock,THE Sector_Edit_Dialog SHALL 内嵌呈现二选一表单:① 移到 [目标赛道下拉](当前赛道不可选)+ 确认按钮 → 调用 `removeSector(id, { strategy: "move", targetSectorId })`;② 「连同股票一起删除」单选 + 确认按钮 → 调用 `removeSector(id, { strategy: "cascade" })`。**用户必须二选一才能确认删除**(INV-6)。
7. WHEN 执行 `move` 策略,THE Use_Sector_Watch SHALL 把所有 `stock.sectorId === id` 的 stock 改为 `targetSectorId`,并刷新这些 stock 的 `updatedAt`,然后从 `state.sectors` 移除该赛道。
8. WHEN 执行 `cascade` 策略,THE Use_Sector_Watch SHALL 收集 `removedIds = stocks.filter(s.sectorId === id).map(s.id)`,从 `state.stocks` 移除这些 stock,从所有 `state.groups[*].tickerIds` 中剔除这些 id(INV-5),然后从 `state.sectors` 移除该赛道。
9. THE Sector_Watch SHALL **不**因 `sector.builtin === true` 而锁定改名 / 删除 / 移动操作 —— builtin 仅作为预置标识(brand/原始)使用,可选地在 UI 上显示一个轻量 badge。**唯一受 INV-7 保护的 builtin 资源是 `Group_All`**。

### Requirement 8: 分组 CRUD 与切换

**User Story:** 作为用户,我希望能给一组「正在跟踪的标的」起个名字(比如「老师持仓」),通过点击切换该分组就能看到该子集 ticker 的赛道分布。

#### Acceptance Criteria

1. THE Group_Bar SHALL 横向显示 `state.groups` 列表,`Group_All` 永远在第一个位置且不显示编辑笔图标,其他 group 在右侧紧邻显示编辑笔图标。
2. THE Group_Bar SHALL 高亮显示 `state.activeGroupId` 对应的 group chip(视觉与 shadcn `Tabs`/`ToggleGroup` 一致)。
3. WHEN 用户点击某个 group chip,THE Use_Sector_Watch SHALL 通过 `setActiveGroup(groupId)` 更新 `state.activeGroupId`;若 `groupId` 不在 `state.groups` 中则回退 `"all"`(INV-4)。
4. THE Group_Bar SHALL 在末尾显示固定按钮 `[+ 新建分组]`,点击打开 `Group_Edit_Dialog`(`mode="create"`)。
5. WHEN 用户点击非 builtin group 的编辑笔图标,THE Sector_Watch SHALL 打开 `Group_Edit_Dialog`(`mode="edit"`,prefilled 该分组字段)。
6. THE Group_Edit_Dialog SHALL 包含字段:分组名(必填,trim 后非空、长度 ≤ 64,且非 builtin 组之间不重名)、「包含的股票」勾选清单(按 sector 分桶展示 ticker,checkbox 多选)。
7. WHEN 用户提交合法 `mode="create"` 表单,THE Use_Sector_Watch SHALL 通过 `addGroup({ name, tickerIds })` 创建新分组,`id = crypto.randomUUID()`、`builtin = undefined`。
8. WHEN 用户提交合法 `mode="edit"` 表单,THE Use_Sector_Watch SHALL 通过 `updateGroup(id, patch)` 更新该分组的 `name` 和/或 `tickerIds`。
9. WHEN 用户在 `mode="edit"` 下点击「删除分组」按钮(仅非 builtin),THE Group_Edit_Dialog SHALL 弹出 `<AlertDialog>` 二次确认;确认后 THE Use_Sector_Watch SHALL 通过 `removeGroup(id)` 删除该分组,且若 `state.activeGroupId === id` 则同步回退到 `"all"`(INV-4)。
10. WHEN `Group_Edit_Dialog` 在 `group.builtin === true`(即 `Group_All`)情况下被触发(理论上不应通过 UI 路径,但若发生),THE Group_Edit_Dialog SHALL 将所有输入和按钮 disabled 并隐藏「删除分组」按钮(INV-7);`removeGroup("all")` 与 `updateGroup("all", patch)` 在 store 层亦为 no-op。

### Requirement 9: 股票 chip 渲染与公司名 popover

**User Story:** 作为用户,我希望 chip 上只显示精炼的 ticker(节省空间),但鼠标悬停或长按时能看到完整公司名,以便在不打断浏览的情况下确认是哪家公司。

#### Acceptance Criteria

1. THE Stock_Chip SHALL 显示 `stock.ticker`(已大写),按 §Requirement 4 应用对应 `heat` 配色与图标。
2. WHEN 桌面环境下用户 hover 在 `Stock_Chip` 上,THE Stock_Chip SHALL 通过 shadcn `Popover` 显示该 stock 的公司名;若 `stock.name` 为空字符串或缺省,popover 显示 fallback 文案为该 stock 的 ticker(避免空 popover)。
3. WHEN 触屏环境下用户长按 `Stock_Chip` ≥ 500ms,THE Stock_Chip SHALL 触发与 hover 等效的 popover;阈值 500ms 是参考值,可在实现期微调。
4. WHEN 用户单击或短按 `Stock_Chip`,THE Stock_Chip SHALL 触发 `onClick` 回调,**不**触发 popover 展示长按动作。
5. THE Stock_Chip SHALL 设置 `aria-label` 包含 `${ticker}${name ? " - " + name : ""}`,以便屏幕阅读器读出完整信息。
6. THE Stock_Chip SHALL 在视觉上保持单行显示、不换行(`white-space: nowrap`),并在过宽时通过 chip 网格 `flex-wrap` 自然换行。

### Requirement 10: SSR 安全与首次挂载

**User Story:** 作为开发者,我希望本模块在 TanStack Start 的 SSR 环境下不崩溃、不破坏 hydration,首次客户端挂载后才读 localStorage。

#### Acceptance Criteria

1. THE Use_Sector_Watch SHALL 在所有 `localStorage` 访问点(read / write / remove)使用 `if (typeof window === "undefined") return ...` 守卫。
2. THE Use_Sector_Watch SHALL 暴露 `ready: boolean` 字段,初始 `false`,在 `useEffect` 内完成首次 `load()` / `seed()` / `setState` 后置为 `true`(参考 `useFinance` 的 ready 模式)。
3. WHEN `ready === false`,THE Sector_Watch_View SHALL 渲染 `null` 或加载占位,**不**渲染依赖 state 的子组件,避免 hydration mismatch。
4. THE Sector_Watch SHALL 在 `import` 路径上不直接执行任何会抛 `ReferenceError: window is not defined` 的副作用代码(所有副作用收敛在 hook 的 `useEffect` 内)。
5. WHEN 模块在 Node 环境(SSR / 测试)被 `import`,THE Sector_Watch SHALL 不抛任何异常。

### Requirement 11: 错误处理路径

**User Story:** 作为用户,我希望操作出错时能看到清晰提示,不会出现白屏、静默失败或数据混乱。

#### Acceptance Criteria

1. WHEN `localStorage.setItem("sector-watch-v1", ...)` 抛出 `QuotaExceededError` 或其他异常,THE Use_Sector_Watch SHALL `console.warn("[sector-watch] failed to persist:", err)` 并触发 sonner toast `toast.error("赛道地图保存失败")`(参考 `useSnapshots.saveSnapshots` 风格)。
2. WHEN `localStorage.getItem` 返回的值无法 `JSON.parse`,THE Use_Sector_Watch SHALL `console.warn` 记录原因,fallback 到 `seed()`,**不**显示 toast(避免初次进入弹错)。
3. WHEN `Stock_Edit_Dialog` / `Sector_Edit_Dialog` / `Group_Edit_Dialog` 表单校验失败,THE Sector_Watch SHALL 在 dialog 顶部 `<Alert variant="destructive">` 内嵌显示错误,**不**调用 store,**不**弹 toast。
4. WHEN `removeSector(id, { strategy: "delete-empty" })` 在赛道下还有 stock 时被调用,THE Use_Sector_Watch SHALL 返回 `{ ok: false, error: "赛道下有股票,需选择移动或级联删除" }`,**不**修改 state;`Sector_Edit_Dialog` 的「确认删除」按钮在用户未选策略前 SHALL 保持 disabled 作为 UI 兜底。
5. WHEN `addStock` 或 `updateStock` 因 INV-1 / INV-2 / INV-8 校验失败,THE Use_Sector_Watch SHALL 返回 `Result<Stock, string>` 中的 `{ ok: false, error }` 对象,**不**修改 state。
6. THE Use_Sector_Watch SHALL **不**抛出未捕获异常;所有路径要么成功,要么返回 `Result.ok = false`,要么在 `assertInvariants` 内部捕获并自愈(INV-4)。

### Requirement 12: 预置数据 (Seed)

**User Story:** 作为新用户,我希望首次进入「赛道地图」就看到丰富的预置赛道与股票,有直接的视觉冲击和上手感,不需要从空白开始。

#### Acceptance Criteria

1. THE Use_Sector_Watch SHALL 在 `seed()` 函数中创建**精确 15 个** builtin 赛道(`builtin: true`),按以下顺序赋 `order: 0..14`(各值连续不缺位):
   1. AI 硬件/算力 / 2. AI 云 / 3. AI 软件 / 4. 半导体(液冷/PCB) / 5. 存储 / 6. 光通信 / 7. 端侧 AI / 芯片 / 8. 量子计算 / 9. 太空 / 10. 加密货币 / 11. 能源/电力(AI 配套) / 12. 生物医药/AI 制药 / 13. 消费/防御 / 14. 金融科技 / 15. 元宇宙/游戏。

   验收:`seed()` 返回的 state.sectors.length === 15,且 `sectors.map(s => s.order).sort((a,b)=>a-b)` 等于 `[0,1,2,...,14]`。

2. THE seed() SHALL 按 `design.md §Seed Data` 表完整插入预置 stocks,涵盖至少以下分布(完整列表以 design 表为准):
   - AI 硬件/算力:NVDA(hot), AMD/AVGO(high), MRVL/TSM(mid)
   - AI 云:MSFT/ORCL(hot), GOOG/META(high), AMZN(mid)
   - AI 软件:NOW(high), RDDT/ADBE/SAP(mid), PYPL(base)
   - 半导体(液冷/PCB):MU/SMCI(high), QCOM/INTC(mid)
   - 量子计算:IONQ(hot), QBTS/RGTI(high)
   - 太空:RKLB(hot), BA(base)
   - 加密货币:CRCL(high)
   - 能源/电力(AI 配套):VST/GEV(hot), NEE/ETN(high), POWL/ENS/OKLO/SMR(mid), FCEL/PLUG/XLE/FLC(base)
   - 生物医药/AI 制药:NVO(hot), RXRX/TEM(high), HUMA(mid)
   - 消费/防御:MCD(mid)
   - 金融科技:SOFI(high)
   - 元宇宙/游戏:RBLX(mid)
   - 光通信:NOK(mid)
3. THE seed() SHALL **不**预置任何 stock 在「存储」「端侧 AI / 芯片」赛道下(因为 MU 和 QCOM 已在「半导体(液冷/PCB)」),这两个赛道按 §Requirement 5.4 仍显示标题 + `[+ 添加股票]` 占位。
4. THE seed() SHALL **不**写入 `XE` 这个 ticker(用户原始清单中含义不明 — Xerox / X Energy / 其他 — 留给用户后续手动添加)。
5. THE seed() SHALL 给所有 stock 设置 `builtin` 字段为 `undefined`(即不写该字段),用户可自由删除/改名/换赛道。
6. THE seed() SHALL 给 `groups` 写入且仅写入一条 builtin 分组 `{ id: "all", name: "全部", tickerIds: [], builtin: true }`。
7. THE seed() SHALL 设置 `activeGroupId = "all"`。
8. THE seed() SHALL 在 `typeof window !== "undefined"` 时立即 `localStorage.setItem("sector-watch-v1", JSON.stringify(state))` 持久化;在 SSR 环境下仅返回内存值。

### Requirement 13: 文件结构与代码风格

**User Story:** 作为代码维护者,我希望本模块的目录结构、命名、风格与现有代码完全一致,这样我打开任意一个文件都不会觉得违和。

#### Acceptance Criteria

1. THE Sector_Watch SHALL 按以下目录结构创建文件:
   - `src/lib/sector-watch-store.ts` — 类型 + load/save/seed/migrate + assertInvariants + `useSectorWatch` hook
   - `src/components/sector-watch/SectorWatchView.tsx` — 容器组件
   - `src/components/sector-watch/GroupBar.tsx` — 分组切换条
   - `src/components/sector-watch/SectorBlock.tsx` — 赛道标题 + chip 网格
   - `src/components/sector-watch/StockChip.tsx` — 单股票 chip
   - `src/components/sector-watch/StockEditDialog.tsx` — 股票表单 dialog
   - `src/components/sector-watch/SectorEditDialog.tsx` — 赛道管理 dialog
   - `src/components/sector-watch/GroupEditDialog.tsx` — 分组表单 dialog
2. THE Sector_Watch SHALL 在 `src/styles.css` 中追加 4 个 `--heat-*` 变量(明暗各一),不修改现有 CSS 变量与样式规则。
3. THE Sector_Watch SHALL 修改 `src/routes/index.tsx`,仅做 §Requirement 1 描述的 Tabs 包裹改造,不调整其他逻辑。
4. THE Sector_Watch SHALL 全部使用 TypeScript strict 模式,字段类型与 `design.md §Data Models` 一致,**不**引入 `any`。
5. THE Sector_Watch SHALL 沿用项目 Prettier 风格(双引号、尾逗号、`printWidth: 100`),所有 import 使用 `@/` 别名。
6. THE Sector_Watch SHALL 使用项目已有的 shadcn 组件:`@/components/ui/{tabs,dialog,alert-dialog,popover,checkbox,input,select,button,alert,form,sonner,badge}`,**不**新增 shadcn 注册或新依赖。
7. THE Sector_Watch SHALL 使用项目已有的 `lucide-react` 图标(`Flame`、`Plus`、`Pencil`、`Trash2`、`ChevronUp`、`ChevronDown` 等),**不**新增图标库依赖。
8. THE Sector_Watch SHALL 使用 `react-hook-form` + `zod` 实现表单(沿用 `IconPicker` / 现有 Dialog 的 form 栈),**不**新增表单库依赖。

### Requirement 14: 与资金看板的隔离与显式非目标

**User Story:** 作为产品负责人,我希望「赛道地图」是一个职责边界清晰的可选模块,不偷偷往资金看板里塞行情、估值、持仓数量这类未来才规划的能力。

#### Acceptance Criteria

1. THE Sector_Watch SHALL **不**记录或显示金额、币种、持仓数量等任何与「钱」相关的字段(brief D5 显式排除)。
2. THE Sector_Watch SHALL **不**调用任何外部行情 API(Yahoo Finance / CoinGecko / 其他),也不预留行情字段(`note` 字段保留但不暴露 UI;UI 不显示「今日涨跌」「市值」等)。
3. THE Sector_Watch SHALL **不**实现搜索框 / 批量导入(粘贴多 ticker)/ 拖拽排序 / 股票笔记 UI(brief D5 显式排除,留作未来路线图项)。
4. THE Sector_Watch SHALL **不**修改、引用或依赖 `useFinance` / `useSnapshots` / `Item` / `Snapshot` / `ExchangeRates` 任何资金看板的类型与 hook。
5. THE Sector_Watch SHALL **不**复用 `finance-dashboard-items-v2` / `finance-dashboard-rates-v1` / `finance-dashboard-snapshots-v1` / `finance-dashboard-allocation-target-v1` 等已有 localStorage KEY。
6. THE Sector_Watch SHALL **不**新增任何 npm 依赖。

### Requirement 15: 性能与规模约束

**User Story:** 作为用户,我希望即使我关注了几百只股票,模块仍然流畅响应,不卡顿。

#### Acceptance Criteria

1. THE Sector_Watch SHALL 在 `state.stocks.length ≤ 500` 时保证 `Visible_Stock_Ids` + `Grouped_By_Sector` 派生计算在主流设备上 < 5ms。
2. THE Sector_Watch SHALL 通过 `useMemo` 缓存派生数据,仅在 `[ready, state.activeGroupId, state.stocks, state.groups]` 中任一变化时重算。
3. THE Sector_Watch SHALL 序列化后的 localStorage 值在 `state.stocks.length ≤ 500` 时不超过 50 KB(典型 ~30 KB),远低于 5 MB 浏览器 quota。
4. THE Sector_Watch SHALL **不**实现虚拟列表 / IndexedDB 迁移 / 增量持久化等优化(YAGNI,本期非目标)。

## Open Questions(留给后续迭代)

> 这些问题在 brainstorming 中无法或不必现在敲定,记录在此供后续追溯;**不**进入本期验收。

1. **`XE` ticker 的真实含义**(Xerox `XRX` / X Energy 未上市 / 其他):seed 不放,留给用户手动添加。
2. **触屏长按 popover 的具体实现细节**:Radix `Popover` 默认依赖 `click`,长按需在 `<StockChip>` 内自行处理 `pointerdown` + `setTimeout`。500ms 阈值在实现期可调整。
3. **`note` 字段的 UI 暴露时机**:数据保留,MVP 隐藏;未来公司分析页若有需求再加。
4. **赛道排序 `order` 字段的精确写入方式**:上下移动用「相邻交换 order」(实现最简)、「整体 reindex」(干净)、「浮点中位数插入」(支持任意位置)。MVP 实现可二选一,设计上不强约束;tasks 阶段决定。
5. **`sector.builtin` 的 UI 展示**:是否需要轻量 badge?MVP 倾向不展示(避免视觉噪声),tasks 阶段再决定。

## 与 Product Roadmap §5 决策原则的映射

| 路线图原则              | 本特性的对应处理                                                                  |
| ----------------------- | --------------------------------------------------------------------------------- |
| 1. 保住零后端默认态     | §Req 14.2 / §Req 14.6 — 无外部 API 调用、无新依赖,纯 localStorage                 |
| 2. 不破坏一眼看懂净资产 | §Req 1.2 — `Tabs.defaultValue = "finance"`,资金看板首屏永远是默认                 |
| 3. 高频操作不加步骤     | §Req 6.1~6.2 / §Req 8.3 — chip 单击编辑、单击切分组,不需要二级菜单                |
| 4. 数据模型向后兼容     | §Req 2.1 / §Req 2.7 — 全新 KEY `sector-watch-v1`,与已有 4 个资金看板 KEY 完全独立 |
| 5. 固定 4 大类不动      | §Req 14.4 — 不引用 `Category` 枚举,不复用 `Item` 数据模型                         |
| 6. 可选模块隔离         | §Req 1.4 — 整模块就是 `<TabsContent value="sectors">` 一棵子树,可独立删除回退     |

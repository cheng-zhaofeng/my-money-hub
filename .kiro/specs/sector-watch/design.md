# Design Document: Sector Watch（赛道地图）

## Overview

「赛道地图」是 My Money Hub 内一个全新的、与「资金看板」**完全独立**的关注列表模块。它聚焦于美股 watchlist 的**赛道分组 + 4 档热度可视化**，不涉及金额、币种、持仓数量,与资金看板的数据模型零耦合。两个模块通过 shadcn `Tabs` 在同一个 `/` 路由顶部切换,现有资金看板内容整体迁入 `<TabsContent value="finance">`,业务逻辑一行不改。

赛道地图的核心心智:**"我关注哪些公司在哪个赛道、有多火"**。用户维护一份全局唯一的股票池(`stocks: Stock[]`),每只股票挂在唯一的赛道(`sectorId`)下,可贴一个 4 档热度标签(hot / high / mid / base)。「分组」(Group)是对股票池的过滤器视图,不是独立 watchlist —— 改一只股票的热度,所有分组同步;删除股票,所有分组的 `tickerIds` 自动剔除。

整体严格遵循路线图 §5 决策原则:零后端、纯 localStorage(SSR-safe)、不破坏一眼看懂净资产、新模块作为可隔离切换的 Tab、复用现有 hook/form/shadcn 栈不引入新风格。

## Architecture

### 模块边界

```mermaid
graph TD
    Index[routes/index.tsx<br/>顶部 Tabs] --> FinTab[TabsContent: 资金看板<br/>SummaryCards + CategorySection × 4 + AllocationSection + AllItemsSection]
    Index --> SecTab[TabsContent: 赛道地图<br/>SectorWatchView]

    SecTab --> Hook[useSectorWatch]
    SecTab --> GroupBar
    SecTab --> SectorBlock
    SecTab --> Dialogs[StockEditDialog<br/>SectorEditDialog<br/>GroupEditDialog]

    SectorBlock --> StockChip
    Hook --> Store[(localStorage<br/>sector-watch-v1)]
    FinTab --> FinStore[(localStorage<br/>finance-dashboard-items-v2)]

    Store -.no link.- FinStore
```

**关键边界**:

- `useSectorWatch` 与 `useFinance` **不互相 import**,两个 store 走两套 localStorage key,可独立测试。
- Tabs 改造对资金看板**零侵入**: 现有 `<SummaryCards>` / `<CategorySection>` / `<AllocationSection>` / `<AllItemsSection>` 等 props/逻辑一律不动,仅外层包一层 `<TabsContent value="finance">`。
- 默认 Tab = `资金看板`,保住路线图原则 §5.2「不破坏一眼看懂净资产」。

### 顶层组件树

```
<Index>
  <Header>...</Header>
  <Tabs defaultValue="finance">
    <TabsList>
      <TabsTrigger value="finance">资金看板</TabsTrigger>
      <TabsTrigger value="sectors">赛道地图</TabsTrigger>
    </TabsList>
    <TabsContent value="finance"> <!-- 现有内容原样 --> </TabsContent>
    <TabsContent value="sectors">
      <SectorWatchView />
    </TabsContent>
  </Tabs>
  <Toaster />
</Index>
```

### 数据流

`useSectorWatch()` **只在 `SectorWatchView` 调用一次**,导出一份完整的 state + 操作集合。子组件全部走 props + callback 上抬模式(沿用 `CategorySection.tsx` 的现有 pattern):

```mermaid
sequenceDiagram
    participant V as SectorWatchView
    participant H as useSectorWatch
    participant LS as localStorage
    participant C as Child (GroupBar/SectorBlock/Dialog)

    V->>H: const { state, addStock, ... } = useSectorWatch()
    H->>LS: load("sector-watch-v1")
    LS-->>H: null（首次）
    H->>H: seed() 写入 12 赛道 + ~70 股票
    H->>LS: save(seed)
    H-->>V: state

    V->>C: <Child state, onAction />
    C->>V: onAction(payload)
    V->>H: addStock(payload)
    H->>H: validate (INV-1 ~ INV-8)
    H->>LS: save(next)
    H-->>V: 新 state（rerender）
```

## Sequence Diagrams

### 新增股票流程

```mermaid
sequenceDiagram
    participant U as User
    participant TB as Toolbar/SectorBlock(+)
    participant D as StockEditDialog
    participant V as SectorWatchView
    participant H as useSectorWatch

    U->>TB: 点击「+ 新增股票」
    TB->>D: open(mode=create)
    U->>D: 输入 ticker / 公司名 / 选 sector / 选 heat
    D->>D: zod 校验<br/>(ticker 非空, 大写后不重复)
    alt 校验失败
        D->>U: <Alert variant="destructive">
    else 校验通过
        D->>V: onSubmit({ticker, name?, sectorId, heat})
        V->>H: addStock(payload)
        H->>H: payload.ticker = ticker.toUpperCase().trim() (INV-8)
        H->>H: 检查 ticker 全局唯一 (INV-1)
        H->>H: 检查 sectorId 存在 (INV-2)
        H->>H: 写入 stocks[]<br/>不动 group.tickerIds
        H-->>V: state'
        D->>D: close
    end
```

### 删除赛道(级联策略)流程

```mermaid
sequenceDiagram
    participant U as User
    participant SD as SectorEditDialog
    participant V as SectorWatchView
    participant H as useSectorWatch

    U->>SD: 点击「删除赛道 X」
    alt 赛道下没有 stock
        SD->>V: onRemoveSector(id, {strategy: "delete-empty"})
        V->>H: removeSector(id)
        H->>H: sectors = sectors.filter(s => s.id !== id)
    else 赛道下有 stock
        SD->>U: 必须二选一(INV-6):<br/>① 移到 [下拉] 目标赛道<br/>② 连同股票一起删除
        U->>SD: 选择策略
        alt 策略 = 移动
            SD->>V: onRemoveSector(id, {strategy:"move", targetSectorId})
            V->>H: removeSector(id, {strategy:"move", targetSectorId})
            H->>H: stocks.filter(s.sectorId === id).forEach(s => s.sectorId = targetSectorId)
            H->>H: sectors = sectors.filter(s => s.id !== id)
        else 策略 = 级联删除
            SD->>V: onRemoveSector(id, {strategy:"cascade"})
            V->>H: removeSector(id, {strategy:"cascade"})
            H->>H: 收集 stocksToRemove = stocks.filter(s => s.sectorId === id).map(s => s.id)
            H->>H: stocks = stocks.filter(s => s.sectorId !== id)
            H->>H: groups.forEach(g => g.tickerIds = g.tickerIds.filter(id => !stocksToRemove.has(id)))<br/>(INV-5)
            H->>H: sectors = sectors.filter(s => s.id !== id)
        end
    end
    H->>H: save() 全量写回 localStorage
```

### 切换分组 + 渲染流程

```mermaid
sequenceDiagram
    participant U as User
    participant GB as GroupBar
    participant V as SectorWatchView
    participant H as useSectorWatch

    U->>GB: 点击分组 chip
    GB->>V: onSelectGroup(groupId)
    V->>H: setActiveGroup(groupId)
    H->>H: 校验 groupId 存在<br/>否则回退 "all" (INV-4)
    H->>H: state.activeGroupId = groupId
    V->>V: useMemo 重算 visibleStockIds
    Note over V: activeGroupId === "all"<br/>→ stocks.map(s.id)<br/>否则 group.tickerIds.filter(在 stocks 中存在)
    V->>V: useMemo 按 sectorId 分桶<br/>每桶 sort by HEAT_RANK desc, then ticker asc
    V->>V: sectors.sort(by order asc).map(=> <SectorBlock>)
```

## Components and Interfaces

### Component 1: `SectorWatchView`

**Purpose**: 唯一持有 `useSectorWatch` 的容器组件,组合 GroupBar / 工具栏 / SectorBlock 列表 / 各 Dialog。是赛道地图模块的根。

**Interface**:

```ts
// 无 props（在 routes/index.tsx 内零参挂载）
function SectorWatchView(): JSX.Element;
```

**Responsibilities**:

- 调用 `useSectorWatch()` 拿到完整 state + actions
- 计算派生数据 `visibleStockIds`、`groupedBySector`(useMemo)
- 渲染 `<GroupBar>` + 工具栏(管理赛道按钮、新增股票按钮、管理分组入口)
- 渲染 `sectors.sort(by order)` 对应的 `<SectorBlock>` 列表(空赛道也显示)
- 控制 `StockEditDialog` / `SectorEditDialog` / `GroupEditDialog` 的开关与 mode

### Component 2: `GroupBar`

**Purpose**: 顶部横向分组 chip 切换条 + 「+ 新建分组」按钮。

**Interface**:

```ts
interface GroupBarProps {
  groups: Group[];
  activeGroupId: string;
  onSelectGroup: (groupId: string) => void;
  onCreateGroup: () => void; // 触发 GroupEditDialog mode=create
  onEditGroup: (groupId: string) => void; // 触发 GroupEditDialog mode=edit；"all" 不触发
}
```

**Responsibilities**:

- 渲染 chip 列表,`activeGroupId` 对应的高亮
- 「all」组永远第一个,且不显示编辑笔图标(INV-7)
- 其他组旁显示笔图标 → `onEditGroup`
- 末尾固定 `[+ 新建分组]` 按钮 → `onCreateGroup`

### Component 3: `SectorBlock`

**Purpose**: 单个赛道的标题 + 该赛道下可见 stocks 的 chip 网格。

**Interface**:

```ts
interface SectorBlockProps {
  sector: Sector;
  stocks: Stock[]; // 已经过过滤 + 排序的 stock 列表
  onAddStock: (sectorId: string) => void; // 打开 StockEditDialog 预填 sector
  onEditStock: (stockId: string) => void; // 点 chip 触发
  onMoveSector: (sectorId: string, dir: "up" | "down") => void; // 仅在管理赛道 dialog 内用，此处不消费
}
```

**Responsibilities**:

- 渲染赛道名 + builtin 标识(若 `sector.builtin`)
- 渲染 chip flex-wrap 网格,每个 chip = `<StockChip>`
- 空赛道场景显示 `[+ 添加股票]` 占位(直接调 `onAddStock`)
- **不**包含赛道删除/改名 UI(那部分在 `SectorEditDialog`)

### Component 4: `StockChip`

**Purpose**: 单只股票的可视化标签,带热度色 + 公司名 popover + 点击编辑入口。

**Interface**:

```ts
interface StockChipProps {
  stock: Stock;
  onClick: () => void; // 触发编辑
}
```

**Responsibilities**:

- 根据 `stock.heat` 应用对应的 CSS 变量背景/前景/边框(见 §Heat Style Tokens)
- `heat === "hot"` 时左侧渲染 `lucide-react` 的 `Flame` 图标
- 显示 `stock.ticker`(大写)
- hover(桌面)或长按(触屏 ≥ 500ms)→ shadcn `Popover` 显示 `stock.name`(若 `name` 缺省,popover 仍显示 ticker 大写形式以避免空 popover)
- 点击主体触发 `onClick`(打开 `StockEditDialog` mode=edit)

### Component 5: `StockEditDialog`

**Purpose**: 新增 / 编辑 / 删除单只股票的统一表单。

**Interface**:

```ts
interface StockEditDialogProps {
  open: boolean;
  mode: "create" | "edit";
  stock?: Stock; // mode=edit 时必填
  presetSectorId?: string; // mode=create 时从 SectorBlock(+) 进入预填
  sectors: Sector[];
  existingTickers: string[]; // 全集 tickers (大写),用于唯一性校验
  onSubmit: (payload: StockFormValues) => void;
  onRemove?: (stockId: string) => void; // 仅 mode=edit
  onCreateSector: (name: string) => string; // inline「+ 新建赛道」回调,返回新 sectorId
  onClose: () => void;
}

interface StockFormValues {
  ticker: string; // 提交前已 trim+toUpperCase
  name?: string;
  sectorId: string;
  heat: Heat;
}
```

**Responsibilities**:

- `react-hook-form` + `zod` 校验
- 字段:Ticker(必填,自动大写)、公司名(选填)、赛道下拉(含「+ 新建赛道」inline 选项)、热度(4 个色块按钮单选,沿用 §Heat Style Tokens 配色)
- 校验失败 → 顶部 `<Alert variant="destructive">`
- mode=edit 时底部红色「删除股票」按钮 → `<AlertDialog>` 二次确认 → 触发 `onRemove`

### Component 6: `SectorEditDialog`

**Purpose**: 管理所有赛道的对话框(改名、上下移、删除、新建)。

**Interface**:

```ts
interface SectorEditDialogProps {
  open: boolean;
  sectors: Sector[];
  stocks: Stock[]; // 用于显示「该赛道有 N 只股票,删除需选择策略」
  onRename: (sectorId: string, name: string) => void;
  onMove: (sectorId: string, dir: "up" | "down") => void;
  onCreate: (name: string) => void;
  onRemove: (sectorId: string, plan: RemoveSectorPlan) => void;
  onClose: () => void;
}

type RemoveSectorPlan =
  | { strategy: "delete-empty" } // 仅当该赛道无 stock 时允许
  | { strategy: "move"; targetSectorId: string }
  | { strategy: "cascade" };
```

**Responsibilities**:

- 列表行内显示:赛道名 (可改) + builtin badge + ↑↓ 按钮 + 删除按钮
- 删除流程:若赛道下还有 stock → 内嵌选择「移到 [下拉] 」or「连同股票一起删除」(INV-6),二者必选其一才能确认
- 底部「+ 新建赛道」inline 输入(回车提交)

### Component 7: `GroupEditDialog`

**Purpose**: 新建 / 编辑 / 删除分组(builtin "all" 组只读展示)。

**Interface**:

```ts
interface GroupEditDialogProps {
  open: boolean;
  mode: "create" | "edit";
  group?: Group; // mode=edit 时必填; "all" 时所有控件 disabled
  sectors: Sector[];
  stocks: Stock[];
  onSubmit: (payload: GroupFormValues) => void;
  onRemove?: (groupId: string) => void;
  onClose: () => void;
}

interface GroupFormValues {
  name: string;
  tickerIds: string[]; // 包含的 Stock.id 数组
}
```

**Responsibilities**:

- 字段:分组名 + 「包含的股票」勾选清单(按赛道分组,checkbox 多选,UI 上展示 ticker)
- builtin 组(`group.builtin === true`,即 "all")所有输入和按钮 disabled,且不显示「删除分组」按钮(INV-7)
- 校验:分组名非空、不与现有非 builtin 分组重名

### Component 8: `useSectorWatch` (hook)

**Purpose**: SectorWatch 模块的唯一数据层入口,封装 load/save/seed/CRUD/不变量校验。

**Interface**:

```ts
interface UseSectorWatchReturn {
  state: SectorWatchState; // { sectors, stocks, groups, activeGroupId }
  ready: boolean; // mount 后 true
  // 股票
  addStock: (input: StockFormValues) => Result<Stock, string>;
  updateStock: (id: string, patch: Partial<StockFormValues>) => Result<Stock, string>;
  removeStock: (id: string) => void;
  // 赛道
  addSector: (name: string) => Sector;
  updateSector: (id: string, patch: Partial<Pick<Sector, "name" | "order">>) => void;
  moveSector: (id: string, dir: "up" | "down") => void;
  removeSector: (id: string, plan: RemoveSectorPlan) => Result<void, string>;
  // 分组
  addGroup: (input: GroupFormValues) => Group;
  updateGroup: (id: string, patch: Partial<GroupFormValues>) => void;
  removeGroup: (id: string) => void;
  setActiveGroup: (groupId: string) => void;
}

type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
```

**Responsibilities**:

- mount 时调 `load()`,首次为空则 `seed()`
- 所有写操作:执行不变量校验(INV-1 ~ INV-8) → 更新内存 state → `save()`
- `save()` 写失败(`QuotaExceededError` 等)→ `console.warn` + sonner toast「赛道地图保存失败」(参考 `useSnapshots`)
- `setActiveGroup` 校验失败回退到 `"all"`(INV-4)

## Data Models

### Model 1: `Heat` (枚举)

```ts
export type Heat = "hot" | "high" | "mid" | "base";

export const HEAT_RANK: Record<Heat, number> = {
  hot: 3,
  high: 2,
  mid: 1,
  base: 0,
};
```

**Validation Rules**:

- 仅这 4 个字符串值合法,默认 `"base"`
- 排序时 `HEAT_RANK[b.heat] - HEAT_RANK[a.heat]` 实现降序

### Model 2: `Sector`

```ts
export interface Sector {
  id: string; // crypto.randomUUID()
  name: string;
  order: number; // 升序;新建 = max(existing.order) + 1
  builtin?: boolean; // 预置赛道 = true
}
```

**Validation Rules**:

- `id`: UUID,全局唯一
- `name`: trim 后非空,长度 ≤ 64
- `order`: number,允许浮点用于上下移动间插入
- `builtin`: 缺省视同 `false`;builtin 赛道**仍可改名/删除**(brief D9 规定 "所有 seed sector 设 builtin: true",但仅作为预置标识使用,删除走 INV-6 级联策略,无额外限制 —— **唯一受 INV-7 保护的 builtin 资源是 `"all"` 分组**)

### Model 3: `Stock`

```ts
export interface Stock {
  id: string;
  ticker: string; // 大写,trim 后非空
  name?: string;
  sectorId: string; // FK → Sector.id
  heat: Heat; // 默认 "base"
  note?: string; // MVP 不暴露 UI
  updatedAt: number;
}
```

**Validation Rules**:

- `id`: UUID,全局唯一
- `ticker`: trim 后非空,自动 `.toUpperCase()`(INV-8);全局大小写无关唯一(INV-1);长度 1~10
- `name`: 可空字符串;长度 ≤ 64
- `sectorId`: 必须命中 `sectors[].id`(INV-2);若加载时悬空,迁移逻辑会迁到第一个 sector(见 §Data Migration)
- `heat`: 4 个枚举值之一
- `note`: 可空,长度 ≤ 256(数据字段保留,MVP UI 不暴露)
- `updatedAt`: `Date.now()` 自动维护

### Model 4: `Group`

```ts
export interface Group {
  id: string; // "all" 是保留 id,代表"全部"
  name: string;
  tickerIds: string[]; // 包含的 Stock.id 数组;"all" 此字段忽略
  builtin?: boolean; // "all" 组 builtin = true
}
```

**Validation Rules**:

- `id`: 自定义组用 UUID;`"all"` 是保留字面量
- `name`: trim 后非空,长度 ≤ 64;非 builtin 组之间不重名
- `tickerIds`: `Stock.id` 数组;读取时自动过滤悬空 id(INV-3),写入时也校验,但允许暂存(便于编辑流程中先选后存)
- `builtin`: 仅 `"all"` 组为 `true`,其改名/删除路径全部 disabled(INV-7)

### Model 5: `SectorWatchState`

```ts
interface SectorWatchState {
  sectors: Sector[];
  stocks: Stock[];
  groups: Group[]; // 至少包含 { id: "all", builtin: true }
  activeGroupId: string; // 默认 "all"
}
```

**Validation Rules**:

- `groups` 数组中**必有**且仅有一个 `id === "all"` 的 builtin 组(seed 时写入,任何写操作前后保持)
- `activeGroupId` 必须在 `groups[].id` 中(INV-4)

### Heat Style Tokens

新增 4 个 oklch CSS 变量到 `src/styles.css`:

```css
:root {
  --heat-hot: oklch(0.62 0.22 25);
  --heat-high: oklch(0.72 0.18 50);
  --heat-mid: oklch(0.85 0.15 95);
  --heat-base: var(--border);
}
.dark {
  --heat-hot: oklch(0.55 0.22 25);
  --heat-high: oklch(0.62 0.18 50);
  --heat-mid: oklch(0.72 0.15 95);
  --heat-base: var(--border);
}
```

| Heat | 背景               | 文字                      | 边框            | 图标                 |
| ---- | ------------------ | ------------------------- | --------------- | -------------------- |
| hot  | `var(--heat-hot)`  | `#fff`                    | none            | `lucide-react/Flame` |
| high | `var(--heat-high)` | `#fff`                    | none            | —                    |
| mid  | `var(--heat-mid)`  | `var(--foreground)` 深灰  | none            | —                    |
| base | `transparent`      | `var(--muted-foreground)` | `var(--border)` | —                    |

## Algorithmic Pseudocode

### 不变量校验集合(每次 save 前调用)

```pascal
PROCEDURE assertInvariants(state: SectorWatchState)
  // INV-1: ticker 大小写无关唯一
  seen ← {}
  FOR EACH stock IN state.stocks DO
    key ← stock.ticker.toUpperCase()
    IF key IN seen THEN THROW "duplicate ticker"
    seen.add(key)
  END FOR

  // INV-2: 每个 stock.sectorId 必须命中
  sectorIds ← Set(state.sectors.map(s => s.id))
  FOR EACH stock IN state.stocks DO
    IF NOT sectorIds.has(stock.sectorId) THEN THROW "dangling sectorId"
  END FOR

  // INV-7: "all" 组 builtin 且 name="全部" 一直存在
  allGroup ← state.groups.find(g => g.id === "all")
  IF allGroup === NULL OR allGroup.builtin !== true THEN
    THROW "builtin group all missing"
  END IF

  // INV-4: activeGroupId 命中
  IF NOT state.groups.some(g => g.id === state.activeGroupId) THEN
    state.activeGroupId ← "all"   // 自愈式回退
  END IF
END PROCEDURE
```

### 渲染派生数据计算

```pascal
ALGORITHM computeVisibleAndGrouped(state)
INPUT: state of type SectorWatchState
OUTPUT: visibleStockIds, groupedBySector

BEGIN
  // 1. visibleStockIds (INV-3 自愈式过滤悬空 id)
  IF state.activeGroupId === "all" THEN
    visibleStockIds ← state.stocks.map(s => s.id)
  ELSE
    activeGroup ← state.groups.find(g => g.id === state.activeGroupId)
    IF activeGroup === NULL THEN
      visibleStockIds ← state.stocks.map(s => s.id)  // INV-4 回退
    ELSE
      stockIdSet ← Set(state.stocks.map(s => s.id))
      visibleStockIds ← activeGroup.tickerIds.filter(id => stockIdSet.has(id))
    END IF
  END IF

  // 2. groupedBySector
  visibleStocks ← state.stocks.filter(s => visibleStockIds.includes(s.id))
  groupedBySector ← Map<sectorId, Stock[]>()
  FOR EACH s IN visibleStocks DO
    bucket ← groupedBySector.get(s.sectorId) ?? []
    bucket.push(s)
    groupedBySector.set(s.sectorId, bucket)
  END FOR

  // 3. 桶内排序: heat desc, then ticker asc(大小写敏感:A-Z 在 a-z 之前;
  //   由于 INV-8 强制 ticker 大写规范化,日常数据下与单纯 ASCII 升序等价)
  FOR EACH (sectorId, bucket) IN groupedBySector DO
    bucket.sort((a, b) =>
      HEAT_RANK[b.heat] - HEAT_RANK[a.heat]
      OR a.ticker.localeCompare(b.ticker, undefined, { sensitivity: "variant" })
    )
  END FOR

  RETURN { visibleStockIds, groupedBySector }
END
```

**Preconditions**:

- `state` 已通过 `assertInvariants`
- `HEAT_RANK` 已定义

**Postconditions**:

- `groupedBySector.get(sectorId)` 返回的数组按 hot → high → mid → base 降序,同档内按 ticker 字典序升序
- `visibleStockIds` 不包含悬空 id
- 不修改 `state`

**Loop Invariants**:

- 桶内排序前,所有元素都是 visible 集合里 sectorId 匹配的 stock
- 桶内排序后,任意 i < j 满足 `HEAT_RANK[bucket[i].heat] >= HEAT_RANK[bucket[j].heat]`

### addStock

```pascal
ALGORITHM addStock(state, input)
INPUT: state, input: { ticker, name?, sectorId, heat }
OUTPUT: Result<Stock, string>; 副作用:state 不可变更新 + save

BEGIN
  ASSERT input.ticker.trim().length > 0
  ASSERT state.sectors.some(s => s.id === input.sectorId)  // INV-2 预检

  normalizedTicker ← input.ticker.trim().toUpperCase()      // INV-8

  // INV-1
  IF state.stocks.some(s => s.ticker.toUpperCase() === normalizedTicker) THEN
    RETURN { ok: false, error: "ticker 已存在" }
  END IF

  newStock ← {
    id: crypto.randomUUID(),
    ticker: normalizedTicker,
    name: input.name?.trim() || undefined,
    sectorId: input.sectorId,
    heat: input.heat,
    updatedAt: Date.now()
  }
  nextStocks ← [...state.stocks, newStock]
  nextState ← { ...state, stocks: nextStocks }
  assertInvariants(nextState)
  save(nextState)
  RETURN { ok: true, value: newStock }
END
```

### removeStock(级联到 groups)

```pascal
ALGORITHM removeStock(state, stockId)
INPUT: state, stockId
OUTPUT: void; 副作用:state 更新 + save

BEGIN
  IF NOT state.stocks.some(s => s.id === stockId) THEN RETURN

  nextStocks ← state.stocks.filter(s => s.id !== stockId)
  nextGroups ← state.groups.map(g => ({
    ...g,
    tickerIds: g.tickerIds.filter(id => id !== stockId)   // INV-5 级联
  }))
  nextState ← { ...state, stocks: nextStocks, groups: nextGroups }
  assertInvariants(nextState)
  save(nextState)
END
```

**Postconditions**:

- 任何 group 的 `tickerIds` 中都不再包含 `stockId`
- INV-1 ~ INV-7 保持成立

### removeSector(级联策略)

```pascal
ALGORITHM removeSector(state, sectorId, plan)
INPUT: state, sectorId, plan: RemoveSectorPlan
OUTPUT: Result<void, string>

BEGIN
  target ← state.sectors.find(s => s.id === sectorId)
  IF target === NULL THEN RETURN { ok: false, error: "sector not found" }

  affectedStocks ← state.stocks.filter(s => s.sectorId === sectorId)
  hasStocks ← affectedStocks.length > 0

  IF hasStocks AND plan.strategy === "delete-empty" THEN
    RETURN { ok: false, error: "赛道下有股票,需选择移动或级联删除" }
  END IF

  CASE plan.strategy OF
    "delete-empty":
      // hasStocks === false 已确认
      nextStocks ← state.stocks
      nextGroups ← state.groups
    "move":
      ASSERT plan.targetSectorId !== sectorId
      ASSERT state.sectors.some(s => s.id === plan.targetSectorId)
      nextStocks ← state.stocks.map(s =>
        s.sectorId === sectorId
          ? { ...s, sectorId: plan.targetSectorId, updatedAt: Date.now() }
          : s
      )
      nextGroups ← state.groups
    "cascade":
      removedIds ← Set(affectedStocks.map(s => s.id))
      nextStocks ← state.stocks.filter(s => NOT removedIds.has(s.id))
      nextGroups ← state.groups.map(g => ({
        ...g,
        tickerIds: g.tickerIds.filter(id => NOT removedIds.has(id))   // INV-5
      }))
  END CASE

  nextSectors ← state.sectors.filter(s => s.id !== sectorId)
  nextState ← { ...state, sectors: nextSectors, stocks: nextStocks, groups: nextGroups }
  assertInvariants(nextState)
  save(nextState)
  RETURN { ok: true, value: undefined }
END
```

**Postconditions**:

- 不存在 `stock.sectorId === sectorId` 的悬空引用
- groups 中不再包含已 cascade 删除的 stock id

### load + seed

```pascal
ALGORITHM load()
OUTPUT: SectorWatchState

BEGIN
  IF typeof window === "undefined" THEN RETURN seed(false)  // SSR: 仅返回内存值,不写 localStorage

  raw ← localStorage.getItem("sector-watch-v1")
  IF raw === NULL THEN RETURN seed(true)

  TRY
    parsed ← JSON.parse(raw)
    state ← migrate(parsed)        // 见 §Data Migration
    assertInvariants(state)        // 自愈:INV-4 回退;其他失败时丢弃部分字段
    RETURN state
  CATCH
    RETURN seed(true)              // 兜底
  END TRY
END

ALGORITHM seed(persist)
OUTPUT: SectorWatchState; 副作用(persist=true):写 localStorage

BEGIN
  // 1. 12 个 builtin sectors,顺序见 §Seed Data
  sectors ← [
    { id: uuid(), name: "AI 硬件/算力",       order: 0, builtin: true },
    { id: uuid(), name: "AI 云",              order: 1, builtin: true },
    { id: uuid(), name: "AI 软件",            order: 2, builtin: true },
    { id: uuid(), name: "半导体(液冷/PCB)",   order: 3, builtin: true },
    { id: uuid(), name: "存储",               order: 4, builtin: true },
    { id: uuid(), name: "光通信",             order: 5, builtin: true },
    { id: uuid(), name: "端侧 AI / 芯片",     order: 6, builtin: true },
    { id: uuid(), name: "量子计算",           order: 7, builtin: true },
    { id: uuid(), name: "太空",               order: 8, builtin: true },
    { id: uuid(), name: "加密货币",           order: 9, builtin: true },
    { id: uuid(), name: "能源/电力(AI 配套)", order: 10, builtin: true },
    { id: uuid(), name: "生物医药/AI 制药",   order: 11, builtin: true },
    { id: uuid(), name: "消费/防御",          order: 12, builtin: true },
    { id: uuid(), name: "金融科技",           order: 13, builtin: true },
    { id: uuid(), name: "元宇宙/游戏",        order: 14, builtin: true }
  ]

  // 2. 按 §Seed Data 表插入 stocks(每条 sectorId 用上面 sectors 对应的 id)
  stocks ← [...]

  // 3. groups 只放 builtin "all"
  groups ← [{ id: "all", name: "全部", tickerIds: [], builtin: true }]

  state ← { sectors, stocks, groups, activeGroupId: "all" }
  IF persist AND typeof window !== "undefined" THEN
    save(state)
  END IF
  RETURN state
END
```

### save (with toast on quota error)

```pascal
ALGORITHM save(state)
BEGIN
  IF typeof window === "undefined" THEN RETURN
  TRY
    localStorage.setItem("sector-watch-v1", JSON.stringify(state))
  CATCH err
    console.warn("[sector-watch] failed to persist:", err)
    toast.error("赛道地图保存失败")
  END TRY
END
```

## Key Functions with Formal Specifications

### `assertInvariants(state) → asserts state is valid`

**Preconditions**: `state` 是结构正确的 `SectorWatchState`(类型可解析)。

**Postconditions**:

- 若返回:state 满足 INV-1, INV-2, INV-7;若 INV-4 不满足则 `state.activeGroupId` 已被自愈式重置为 `"all"`
- 若抛出:state 违反 INV-1 或 INV-2 或 INV-7

**Loop Invariants**: 在 ticker 唯一性循环中,`seen` 始终是已扫描过的 stock 的 ticker 大写集合。

### `computeVisibleAndGrouped(state) → { visibleStockIds, groupedBySector }`

**Preconditions**: `state` 已通过 `assertInvariants`。

**Postconditions**:

- 返回值是 state 的纯函数派生
- `groupedBySector.get(sec.id)` 返回排序好的数组(heat desc → ticker asc)
- 不修改 `state`

**Loop Invariants**: 桶内排序后,前缀严格降序(heat 维度);同 heat 的子段严格升序(ticker 维度)。

### `addStock(state, input) → Result<Stock, string>`

**Preconditions**:

- `input.ticker.trim().length > 0`
- `state.sectors.some(s => s.id === input.sectorId)`

**Postconditions**:

- 成功:`nextState.stocks.length === state.stocks.length + 1`,且新 stock 的 ticker 已 `toUpperCase().trim()`,且 INV-1 ~ INV-8 全成立
- 失败:不修改 state,返回错误字符串

**Loop Invariants**: 唯一性检查不依赖循环不变式(线性扫描)。

### `removeStock(state, stockId) → void`

**Preconditions**: `stockId` 可以不存在(无副作用 fall-through)。

**Postconditions**:

- `state.stocks.every(s => s.id !== stockId)`
- `state.groups.every(g => g.tickerIds.every(id => id !== stockId))` (INV-5)
- INV-1 ~ INV-7 保持

### `removeSector(state, sectorId, plan) → Result<void, string>`

**Preconditions**:

- `sectorId` 必须存在
- `plan.strategy === "delete-empty"` 时,该赛道下不能有 stock(否则返回错误)
- `plan.strategy === "move"` 时,`plan.targetSectorId` 必须存在且不等于 `sectorId`

**Postconditions**:

- `state.sectors.every(s => s.id !== sectorId)`
- `state.stocks.every(s => s.sectorId !== sectorId)`(INV-2 保持)
- `cascade` 路径下,被级联删除的 stock id 也从所有 group 的 tickerIds 中移除(INV-5)

### `setActiveGroup(state, groupId) → void`

**Preconditions**: `groupId` 是任意字符串(可以无效)。

**Postconditions**:

- 若 `state.groups.some(g => g.id === groupId)`,则 `state.activeGroupId === groupId`
- 否则 `state.activeGroupId === "all"` (INV-4 自愈)

## Example Usage

```ts
// SectorWatchView.tsx
import { useMemo, useState } from "react";
import { useSectorWatch, HEAT_RANK } from "@/lib/sector-watch-store";
import { GroupBar } from "@/components/sector-watch/GroupBar";
import { SectorBlock } from "@/components/sector-watch/SectorBlock";
import { StockEditDialog } from "@/components/sector-watch/StockEditDialog";

export function SectorWatchView() {
  const sw = useSectorWatch();
  const [editingStockId, setEditingStockId] = useState<string | null>(null);
  const [creatingForSector, setCreatingForSector] = useState<string | null>(null);

  const { visibleStockIds, groupedBySector } = useMemo(() => {
    if (!sw.ready) return { visibleStockIds: [], groupedBySector: new Map() };

    const visibleStockIds =
      sw.state.activeGroupId === "all"
        ? sw.state.stocks.map((s) => s.id)
        : (sw.state.groups.find((g) => g.id === sw.state.activeGroupId)?.tickerIds ?? []).filter(
            (id) => sw.state.stocks.some((s) => s.id === id),
          );

    const visibleSet = new Set(visibleStockIds);
    const groupedBySector = new Map<string, typeof sw.state.stocks>();
    for (const s of sw.state.stocks) {
      if (!visibleSet.has(s.id)) continue;
      const bucket = groupedBySector.get(s.sectorId) ?? [];
      bucket.push(s);
      groupedBySector.set(s.sectorId, bucket);
    }
    for (const bucket of groupedBySector.values()) {
      bucket.sort(
        (a, b) =>
          HEAT_RANK[b.heat] - HEAT_RANK[a.heat] ||
          a.ticker.localeCompare(b.ticker, undefined, { sensitivity: "variant" }),
      );
    }
    return { visibleStockIds, groupedBySector };
  }, [sw.ready, sw.state]);

  if (!sw.ready) return null;

  const sortedSectors = [...sw.state.sectors].sort((a, b) => a.order - b.order);

  return (
    <div className="space-y-6">
      <GroupBar
        groups={sw.state.groups}
        activeGroupId={sw.state.activeGroupId}
        onSelectGroup={sw.setActiveGroup}
        onCreateGroup={() => {/* open GroupEditDialog */}}
        onEditGroup={(id) => {/* open GroupEditDialog */}}
      />
      <div className="space-y-4">
        {sortedSectors.map((sector) => (
          <SectorBlock
            key={sector.id}
            sector={sector}
            stocks={groupedBySector.get(sector.id) ?? []}
            onAddStock={(sectorId) => setCreatingForSector(sectorId)}
            onEditStock={(stockId) => setEditingStockId(stockId)}
            onMoveSector={sw.moveSector}
          />
        ))}
      </div>
      {/* dialogs ... */}
    </div>
  );
}
```

## Correctness Properties

> 这些不变量是数据层的**契约**。任何 CRUD 操作前后都必须成立。后续 tasks 阶段可作为属性测试(property-based test)的基础。

- **INV-1 (Ticker 唯一)**: `∀ i, j: i ≠ j ⟹ stocks[i].ticker.toUpperCase() ≠ stocks[j].ticker.toUpperCase()`
- **INV-2 (Sector 引用完整)**: `∀ s ∈ stocks: ∃ sec ∈ sectors. sec.id === s.sectorId`
- **INV-3 (Group ticker 引用自愈)**: 渲染派生层 `visibleStockIds` 中,`∀ id ∈ visibleStockIds: ∃ s ∈ stocks. s.id === id`(读取时过滤悬空,写入端不强制即时清理)
- **INV-4 (activeGroupId 命中)**: `∃ g ∈ groups. g.id === state.activeGroupId`;否则在 `assertInvariants` 中自愈式回退到 `"all"`
- **INV-5 (删除 stock 级联 group)**: `removeStock(state, id)` 后,`∀ g ∈ groups: id ∉ g.tickerIds`
- **INV-6 (删除 sector 必选策略)**: `removeSector(state, id, plan)`:若该赛道有 stock,则 `plan.strategy ∈ {"move", "cascade"}`;`"delete-empty"` 仅适用空赛道
- **INV-7 (builtin "all" 不可改名/删除)**: `state.groups` 中始终存在 `id === "all"`、`builtin === true`、`name === "全部"` 的 group;UI 层禁用其改名/删除控件
- **INV-8 (Ticker 自动规范化)**: 任何写入路径(addStock / updateStock)进入 store 前,`stock.ticker === input.ticker.trim().toUpperCase()`

**Heat 排序属性(派生层)**:

- **PROP-Heat-Order**: `∀ sectorId, bucket = groupedBySector.get(sectorId): ∀ i < j: HEAT_RANK[bucket[i].heat] >= HEAT_RANK[bucket[j].heat]`
- **PROP-Ticker-Tiebreak**: `∀ i < j: bucket[i].heat === bucket[j].heat ⟹ bucket[i].ticker.localeCompare(bucket[j].ticker) <= 0`

**Tabs 改造对资金看板零侵入(架构属性)**:

- **PROP-Finance-Untouched**: `<TabsContent value="finance">` 内嵌的 `<SummaryCards>` / `<CategorySection>` / `<AllocationSection>` / `<AllItemsSection>` 的 props、import、业务逻辑与改造前完全一致(diff 仅是包了一层标签)。

## Error Handling

### Error Scenario 1: localStorage 写入失败(QuotaExceededError)

**Condition**: `localStorage.setItem("sector-watch-v1", ...)` 抛错(配额满 / 私密浏览模式)。

**Response**:

- `console.warn("[sector-watch] failed to persist:", err)`
- sonner toast: `"赛道地图保存失败"`(参考 `useSnapshots.saveSnapshots`)
- 内存 state 仍然更新(用户在当前会话中能继续操作)

**Recovery**: 下一次成功 save 即恢复;不引入重试或独立持久层。

### Error Scenario 2: localStorage 读取失败(JSON parse error / 字段类型异常)

**Condition**: `JSON.parse` 抛错,或 parsed 结构无法被 `migrate()` 修复。

**Response**:

- 静默 fallback 到 `seed(true)`(覆盖损坏数据)
- **不**显示 toast(避免用户初次进入时弹错)
- `console.warn` 记录原因供调试

**Recovery**: seed 后状态自动可用。用户可通过未来的导入功能恢复(MVP 不做导入)。

### Error Scenario 3: 表单校验失败(addStock / updateStock)

**Condition**: ticker 重复、ticker 空、sector 无效。

**Response**:

- Dialog 顶部 `<Alert variant="destructive">` 显示具体错误
- **不**关闭 Dialog,**不**调用 store
- 不弹 toast(就近提示原则)

**Recovery**: 用户修正后重新提交。

### Error Scenario 4: 删除赛道时未选策略

**Condition**: `removeSector` 被调用但 `plan.strategy === "delete-empty"` 且赛道下有 stock(理论上不应发生,UI 应已强制选择)。

**Response**:

- `removeSector` 返回 `Result.ok=false, error="赛道下有股票,需选择移动或级联删除"`
- `SectorEditDialog` 的「确认删除」按钮在用户未选策略前保持 disabled —— 这是 UI 层的兜底防御

**Recovery**: 用户选定策略后再点确认。

### Error Scenario 5: 悬空数据(导入或手动篡改后)

**Condition**: `state.stocks[*].sectorId` 不在 `sectors` 中,或 `groups[*].tickerIds` 含失效 id。

**Response**:

- `migrate()` 在 load 阶段把所有失 sectorId 的 stock 迁到 `sectors[0]`(确保 INV-2)
- `groups[*].tickerIds` 不在 load 阶段清理,而是在每次 visibleStockIds 计算时过滤(INV-3 自愈式)。这避免了对历史数据的破坏性写回。

**Recovery**: 自动,无需用户介入。

## Testing Strategy

### Unit Testing Approach

**当前项目无测试框架。** 路线图 §5 的 YAGNI 原则下,MVP 不强行引入 vitest;以后引入时按 Red-Green-Refactor 走即可。但**纯函数模块**(`assertInvariants`、`computeVisibleAndGrouped`、`addStock` 等不变量逻辑)写法上必须满足"易于无需 React 的 Node 单测"的可测性:

- 所有数据层逻辑置于 `src/lib/sector-watch-store.ts`,**纯函数 + 状态参数显式传入**
- hook 内部仅做 `useState` / `useEffect` / `localStorage` 的桥接
- 副作用入口只有 `save()` 和 toast 调用,易于 mock

### Property-Based Testing Approach

后续引入 fast-check(项目已有 React/TS 生态,fast-check 是首选)时,以下不变量适合直接转成属性测试。设计阶段先固化,任务阶段再决定是否实施。

**Property Test Library**: `fast-check`(待引入)。

适合属性测试的不变量:

- INV-1 / INV-8: 任意随机 stocks 序列经过若干 add/update 操作后,ticker 大小写无关唯一且全大写
- INV-5: 任意 group 包含若干 stockIds,执行 removeStock 后 group.tickerIds 必然不再包含被删 id
- INV-2: removeSector + cascade/move 策略后,stocks[*].sectorId 全部命中 sectors
- PROP-Heat-Order + PROP-Ticker-Tiebreak: 任意 stocks 集合经过 computeVisibleAndGrouped 后,每个 bucket 严格满足排序谓词

适合 example-based 测试:

- INV-7: "all" 组的 immutable 行为(改名/删除尝试 → no-op + 错误)
- INV-6: removeSector("delete-empty") 在赛道有 stock 时返回错误

### Integration Testing Approach

**MVP 不做。** 改造对现有资金看板零侵入,人工冒烟覆盖以下路径即可:

- Tabs 切换不丢失资金看板状态
- 新模块首次 mount 触发 seed,12 个赛道 + ~70 股票按设计表呈现
- 跨 Tab 切换 + 刷新页面后,赛道地图状态从 localStorage 恢复

## Performance Considerations

- **Stock 规模**:MVP 设计上限 < 500(用户给出 ~70 起步)。`computeVisibleAndGrouped` 全量扫描 + 桶排序对 500 元素是亚毫秒级。
- **localStorage 写频率**:每次 CRUD 写一次。值序列化大小估算 ≤ 30 KB(500 stock × ~60 byte JSON 上限),远低于 localStorage 5 MB quota。
- **首次渲染**:SSR 安全 —— `load()` 在 `typeof window === "undefined"` 时返回内存 seed,客户端 mount 后再读真实 localStorage 避免 hydration mismatch(沿用 `useFinance` 的 `ready` 标志位 pattern)。
- **不做的优化**(YAGNI): virtual list、IndexedDB 迁移、增量持久化。

## Security Considerations

- 数据 100% 本地,不上传任何外部服务,继承资金看板的隐私保证(路线图 §5 「保住零后端默认态」)。
- 用户输入字段(ticker / name / sector name / group name)长度受 zod 校验上限保护,渲染走 React 默认 escape,无 XSS 通路。
- `note` 字段虽未在 MVP UI 暴露,但**不存在自由 HTML 渲染**,后续暴露时也走纯文本。

## Dependencies

**全部已存在,无新增**:

- React 19、TanStack Start / Router(现有)
- `@/components/ui/{tabs,dialog,alert-dialog,popover,checkbox,input,select,button,alert,form}` —— shadcn 已生成
- `lucide-react`(`Flame`、`Pencil`、`Plus`、`Trash2`、`ChevronUp`、`ChevronDown` 等)
- `react-hook-form` + `zod` —— 现有 form 栈
- `sonner`(toast)—— 已用于 `useSnapshots`
- `crypto.randomUUID` —— Node + 现代浏览器原生

**新增 CSS 变量**:`--heat-hot` / `--heat-high` / `--heat-mid` / `--heat-base`(明暗模式各一份),写入 `src/styles.css`。

## File Structure

```
src/lib/
  sector-watch-store.ts        # 类型 + load/save/seed + assertInvariants + useSectorWatch
src/components/sector-watch/
  SectorWatchView.tsx          # 唯一持有 hook 的容器
  GroupBar.tsx                 # 分组切换条
  SectorBlock.tsx              # 赛道标题 + chip 网格
  StockChip.tsx                # 单股票 chip(热度色 + Popover 公司名 + click 编辑)
  StockEditDialog.tsx          # 新增/编辑/删除股票
  SectorEditDialog.tsx         # 管理赛道(含级联策略)
  GroupEditDialog.tsx          # 新增/编辑/删除分组
src/routes/index.tsx           # 改:加 Tabs 包裹
src/styles.css                 # 加:--heat-* 4 个 token(明暗各一)
```

## Seed Data

**12 个 builtin 赛道(order 0~14,按下表顺序)**,以及对应预置股票。

> **注意**:用户原表共 15 行,涵盖了 12+ 类目(如「消费/防御」「金融科技」「元宇宙/游戏」也属于 builtin),全部写入 seed。

| order | 赛道               | hot 🔥     | high 🟧    | mid 🟡               | base ⬜              |
| ----- | ------------------ | ---------- | ---------- | -------------------- | -------------------- |
| 0     | AI 硬件/算力       | NVDA       | AMD, AVGO  | MRVL, TSM            | —                    |
| 1     | AI 云              | MSFT, ORCL | GOOG, META | AMZN                 | —                    |
| 2     | AI 软件            | —          | NOW        | RDDT, ADBE, SAP      | PYPL                 |
| 3     | 半导体(液冷/PCB)   | —          | MU, SMCI   | QCOM, INTC           | —                    |
| 4     | 存储               | —          | —          | —                    | —                    |
| 5     | 光通信             | —          | —          | NOK                  | —                    |
| 6     | 端侧 AI / 芯片     | —          | —          | —                    | —                    |
| 7     | 量子计算           | IONQ       | QBTS, RGTI | —                    | —                    |
| 8     | 太空               | RKLB       | —          | —                    | BA                   |
| 9     | 加密货币           | —          | CRCL       | —                    | —                    |
| 10    | 能源/电力(AI 配套) | VST, GEV   | NEE, ETN   | POWL, ENS, OKLO, SMR | FCEL, PLUG, XLE, FLC |
| 11    | 生物医药/AI 制药   | NVO        | RXRX, TEM  | HUMA                 | —                    |
| 12    | 消费/防御          | —          | —          | MCD                  | —                    |
| 13    | 金融科技           | —          | SOFI       | —                    | —                    |
| 14    | 元宇宙/游戏        | —          | —          | RBLX                 | —                    |

> **设计判断 / 已合并的冲突**:
>
> 1. **MU 重复**:用户原清单里 MU(Micron)既出现在「半导体(液冷/PCB)」也出现在「存储」。和 D3「每只股票只挂一个赛道」直接冲突。**统一只放在「半导体(液冷/PCB)」**,因为 MU 当前的市场叙事核心是 AI 内存(HBM)所属的半导体板块,而不是传统存储。这是设计判断,记录在此处供未来追溯。
> 2. **存储赛道无 stock**:由于 MU 已挪走,「存储」「端侧 AI / 芯片」实际无 seed stock。仍按 D9「空赛道也显示标题 + 「+ 添加股票」占位」渲染,用户后续可手动加股票或在「管理赛道」里删除。
> 3. **端侧 AI / 芯片 vs 半导体重复**:用户原表「端侧 AI / 芯片」下放了 QCOM,但「半导体(液冷/PCB)」mid 档也是 QCOM。同样冲突 D3。**统一只放在「半导体(液冷/PCB)」**,理由同 MU(AI 资本市场叙事更靠近半导体主题)。
> 4. **groups seed**:只有 `{ id: "all", name: "全部", tickerIds: [], builtin: true }` 一条,不预置任何示例自定义分组。
> 5. **seed stocks 不设 builtin**:用户可以自由删除/改名/换赛道。仅 builtin 标识用于 UI 上对预置赛道做轻微视觉区分(可选 badge)。

## Data Migration

**当前是 v1**,无历史版本需迁移。`migrate(parsed)` 在 v1 阶段做的是"自愈式补全":

- 缺失 `groups` 字段 → 写入 `[{id:"all", name:"全部", tickerIds:[], builtin:true}]`
- 缺失 / 失效 `activeGroupId` → 设为 `"all"`(INV-4)
- `stock.sectorId` 不在 `sectors` 中 → 迁到 `sectors[0].id`(若 sectors 为空,直接丢弃该 stock)
- `stock.ticker` 未规范化 → `.trim().toUpperCase()`(INV-8)
- 重复 ticker(大小写无关) → 保留 `updatedAt` 最大者,其他丢弃

未来若引入破坏性 schema 改动,key 升级到 `sector-watch-v2`,并写显式迁移函数(参考 `finance-store.ts` 的 v1→v2 处理)。

## Open Questions

记录无法在 brainstorm 中确认、留给后续迭代的问题:

1. **"XE" ticker 含义不明**:用户原始清单里出现「XE」,但语义模糊(Xerox `XRX` / X Energy 未上市 / 其他)。**seed 不放**,留给用户后续手动添加并指定赛道。
2. **触屏长按显示 Popover 的实现细节**:在 brief D5 已敲定"chip hover/长按显示公司名 popover";Radix Popover 默认依赖 click,长按需在 `<StockChip>` 内自行处理 `pointerdown` + `setTimeout` 触发 popover。具体阈值(500 ms)在实现期可调整。
3. **`note` 字段的 UI 暴露时机**:数据保留,MVP 隐藏;路线图 P1 阶段如有公司分析需求再加。
4. **赛道排序持久化的精确 order 值**:`order: number`,新建 = max + 1。上下移动用 `(prev.order + next.order) / 2`(浮点插入)还是整体 reindex?MVP 实现可二选一,设计上不强约束。建议任务阶段实现成"上下移交换 order 值",最简单。

## 与现有代码契合度 / 路线图原则映射

| 路线图原则 (§5)         | 本设计的对应处理                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------- |
| 1. 保住零后端默认态     | 整模块只用 localStorage,无任何外部 fetch,seed 离线可用                                |
| 2. 不破坏一眼看懂净资产 | Tab 默认 `资金看板`,赛道地图作为同级 Tab,资金看板内容零改动                           |
| 3. 高频操作不加步骤     | 不影响资金看板的余额更新交互;赛道地图自身的高频操作(切分组、点 chip 编辑)都是单次点击 |
| 4. 数据模型向后兼容     | 全新 key `sector-watch-v1`,与 `finance-dashboard-items-v2` 解耦;`migrate()` 框架预留  |
| 5. 固定 4 大类不动      | 不触碰 `Category` 枚举,不复用 `Item` 数据模型                                         |
| 6. 可选模块隔离         | 整个模块就是 `<TabsContent value="sectors">` 一棵子树,可独立删除回退                  |

| 现有约定               | 本设计的复用                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `useFinance` hook 形态 | `useSectorWatch` 完全同构:`useState` + `useEffect` mount load + setter 内 save     |
| KEY 命名               | `sector-watch-v1` 沿用 `<feature>-v<N>` 命名                                       |
| SSR guard              | 所有 localStorage 访问包 `if (typeof window === "undefined")`                      |
| Form 栈                | `react-hook-form` + `zod` + shadcn `Form` / `Alert`                                |
| Toast                  | `sonner`,与 `useSnapshots.saveSnapshots` 一致的「写失败 console.warn + toast」流程 |
| 子组件 props/callback  | 沿用 `CategorySection.tsx` 的 props 上抬模式;hook 只在容器组件调一次               |

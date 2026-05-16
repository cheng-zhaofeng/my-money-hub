# Implementation Plan: 赛道地图（Sector Watch）

## Overview

按 `design.md` 与 `requirements.md`,本次改动新增 **9 个文件**(1 个 store + 7 个 view 组件 + 0 个新依赖)、**修改 2 个文件**(`src/styles.css` 加 4 个 token、`src/routes/index.tsx` 加 Tabs 包裹):

- 新增 `src/lib/sector-watch-store.ts`:类型 + `HEAT_RANK` + `assertInvariants` + `migrate` + `load/save/seed` + `useSectorWatch` hook
- 新增 `src/components/sector-watch/`:`StockChip.tsx` / `SectorBlock.tsx` / `GroupBar.tsx` / `StockEditDialog.tsx` / `SectorEditDialog.tsx` / `GroupEditDialog.tsx` / `SectorWatchView.tsx`
- 修改 `src/styles.css`:追加 `--heat-hot` / `--heat-high` / `--heat-mid` / `--heat-base`,明暗各一份
- 修改 `src/routes/index.tsx`:在 header 之后包一层 shadcn `Tabs`,资金看板内容迁入 `<TabsContent value="finance">`,新增 `<TabsContent value="sectors"><SectorWatchView /></TabsContent>`

**本项目当前无测试框架**(`package.json` 无 vitest / jest)。按 sp-principles + YAGNI,本期**不**引入测试框架;design §10 / requirements §3 的不变量与排序属性,通过 TypeScript 严格类型 + `assertInvariants` 运行时校验 + 纯函数姿态(easy-to-test 但不强行测)落地,未来引入 vitest+fast-check 时可直接转成属性测试。

## Tasks

- [x] 1. 数据层:类型与 store 模块(基础设施)
  - [x] 1.1 新建 `src/lib/sector-watch-store.ts`,定义类型与常量
    - 导出类型:`Heat`(`"hot" | "high" | "mid" | "base"`)、`Sector`、`Stock`、`Group`、`SectorWatchState`、`StockFormValues`、`GroupFormValues`、`RemoveSectorPlan`、`Result<T,E>`
    - 字段名严格按 design §Data Models 与 requirements §Req 2.2~2.4(`Sector.{id,name,order,builtin?}` / `Stock.{id,ticker,name?,sectorId,heat,note?,updatedAt}` / `Group.{id,name,tickerIds,builtin?}` / `SectorWatchState.{sectors,stocks,groups,activeGroupId}`)
    - 导出常量 `HEAT_RANK: Record<Heat, number> = { hot: 3, high: 2, mid: 1, base: 0 }`
    - 导出常量 `STORAGE_KEY = "sector-watch-v1"`、`ALL_GROUP_ID = "all"`
    - 文件风格:英文注释、双引号、尾逗号、`@/` 别名;不引入 `any`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 13.1, 13.4, 13.5_
    - _Design: §Data Models, §File Structure_

  - [x] 1.2 实现 SSR-safe 的 `load` / `save` / `seed` / `migrate` 纯函数
    - `function load(): SectorWatchState`:`typeof window === "undefined"` → 返回内存 seed 但不写 localStorage(SSR 守卫);`localStorage.getItem(STORAGE_KEY) === null` → 调用 `seed(true)`;读取后 `JSON.parse` 抛错或 `migrate` 无法修复 → fallback `seed(true)`,`console.warn` 不弹 toast
    - `function save(state)`:`typeof window === "undefined"` 早返回;`try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)) } catch (err) { console.warn("[sector-watch] failed to persist:", err); toast.error("赛道地图保存失败") }`(import sonner toast)
    - `function seed(persist: boolean): SectorWatchState`:按 requirements §Req 12 创建 15 个 builtin sectors(顺序与 `order: 0..14` 对应)+ design §Seed Data 表完整 stocks + 单条 builtin `{ id: "all", name: "全部", tickerIds: [], builtin: true }` group + `activeGroupId: "all"`;`persist && typeof window !== "undefined"` 时 `save(state)`
    - `function migrate(parsed: unknown): SectorWatchState`:自愈式补全 — 缺 `groups` 字段补 builtin all;`activeGroupId` 不命中 → `"all"`;`stock.sectorId` 失效 → 迁到 `sectors[0]`(若 sectors 空则丢弃 stock);`stock.ticker` 未规范化 → `.trim().toUpperCase()`;同 ticker 重复 → 保留 `updatedAt` 最大者;`group.tickerIds` 不在此处清理(INV-3 自愈走派生层)
    - 所有副作用收敛在 `load` 的 fallback 与 `save`,不在模块顶层执行
    - _Requirements: 2.1, 2.5, 2.6, 2.7, 2.10, 2.11, 10.1, 10.4, 10.5, 11.1, 11.2_
    - _Design: §Data Migration, §Algorithmic Pseudocode (load + seed, save)_

  - [x] 1.3 实现 `assertInvariants(state)` 与不变量逻辑
    - 校验 INV-1(ticker 大小写无关唯一,违反 → throw)
    - 校验 INV-2(`stock.sectorId` 必须在 `sectors` 中,违反 → throw)
    - 校验 INV-7(始终存在 `id === "all"` ∧ `builtin === true` ∧ `name === "全部"` 的 group,违反 → throw)
    - INV-4 自愈:若 `state.activeGroupId` 不在 `groups` 中,**就地修改** `state.activeGroupId = "all"`(注意:这是该函数唯一允许的 mutation)
    - INV-3 不在此函数处理,延迟到派生层
    - 函数签名:`function assertInvariants(state: SectorWatchState): void`,异常类型用 `Error(...)`,文案为 `"INV-X 违反:..."` 便于调试
    - _Requirements: 3.1, 3.2, 3.4, 3.7, 11.6_
    - _Design: §Algorithmic Pseudocode (assertInvariants), §Correctness Properties_

  - [x] 1.4 实现 store 写操作:`addStock` / `updateStock` / `removeStock`(纯函数版本,接受并返回 state)
    - `function addStock(state, input): Result<{ state, stock }, string>`:trim+toUpperCase ticker(INV-8) → 校验 ticker 非空 → 校验 sectorId 存在 → 唯一性校验(INV-1)→ 构造 newStock(`crypto.randomUUID`)→ `nextState`,`assertInvariants(nextState)`,返回 `{ ok: true, value: { state: nextState, stock: newStock } }`;任一校验失败返回 `{ ok: false, error }` 不修改入参
    - `function updateStock(state, id, patch): Result<{ state, stock }, string>`:同上,变化仅在已有 stock 上 merge;若 patch 改 ticker 走 INV-8 + INV-1;若改 sectorId 走 INV-2;`updatedAt = Date.now()`
    - `function removeStock(state, id): SectorWatchState`:从 `state.stocks` 过滤 + 从所有 `state.groups[*].tickerIds` 过滤(INV-5),返回新 state
    - 所有函数都是纯的、无副作用、不写 localStorage
    - _Requirements: 3.1, 3.2, 3.5, 3.8, 6.4, 6.7, 6.8, 6.9, 11.5_
    - _Design: §Algorithmic Pseudocode (addStock, removeStock), §Key Functions with Formal Specifications_

  - [x] 1.5 实现 store 写操作:`addSector` / `updateSector` / `moveSector` / `removeSector`(纯函数版本)
    - `function addSector(state, name): { state, sector }`:trim 校验 → `order = max(state.sectors.map(s.order)) + 1`(空数组取 `0`)→ `crypto.randomUUID` → 返回新 state
    - `function updateSector(state, id, patch)`:仅允许 patch `name` / `order`;name trim+长度校验,失败 throw
    - `function moveSector(state, id, dir: "up" | "down")`:**相邻交换 order** 实现(open question §4 中三选一,选最简);首行 `up` / 末行 `down` no-op
    - `function removeSector(state, id, plan: RemoveSectorPlan): Result<SectorWatchState, string>`:
      - 找 affectedStocks
      - `plan.strategy === "delete-empty"` 且 affectedStocks.length > 0 → 返回 `{ ok: false, error: "赛道下有股票,需选择移动或级联删除" }`(INV-6)
      - `"move"` → ASSERT `targetSectorId !== id` ∧ 存在;改 affectedStocks 的 sectorId,刷新 updatedAt
      - `"cascade"` → 收集 removedIds,从 stocks 与所有 groups[*].tickerIds 同步剔除(INV-5)
      - 最后从 sectors 中过滤掉 id,`assertInvariants` 后返回 ok
    - _Requirements: 3.2, 3.5, 3.6, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 11.4, 11.5_
    - _Design: §Algorithmic Pseudocode (removeSector)_

  - [x] 1.6 实现 store 写操作:`addGroup` / `updateGroup` / `removeGroup` / `setActiveGroup`(纯函数版本)
    - `function addGroup(state, input): { state, group }`:trim 校验、长度 ≤ 64、与现有非 builtin 组不重名;`id = crypto.randomUUID()`,`builtin = undefined`
    - `function updateGroup(state, id, patch): SectorWatchState`:若 `id === "all"` → no-op 直接返回入参(INV-7);否则 merge `name` / `tickerIds`,name trim 校验
    - `function removeGroup(state, id): SectorWatchState`:若 `id === "all"` → no-op(INV-7);否则过滤;若 `state.activeGroupId === id` 则 `assertInvariants` 自愈式回退到 `"all"`(INV-4)
    - `function setActiveGroup(state, id): SectorWatchState`:返回 `{ ...state, activeGroupId: id }`,`assertInvariants` 内部若不命中会自愈
    - 全部纯函数;副作用化由后续 hook 包装
    - _Requirements: 3.4, 3.7, 8.7, 8.8, 8.9, 8.10, 11.6_
    - _Design: §Algorithmic Pseudocode (assertInvariants 自愈)_

  - [x] 1.7 实现 `useSectorWatch` hook
    - 签名见 design §Components and Interfaces / Component 8 的 `UseSectorWatchReturn`
    - state:`useState<SectorWatchState>` 初始 `{ sectors:[], stocks:[], groups:[{id:"all",name:"全部",tickerIds:[],builtin:true}], activeGroupId:"all" }`(SSR 稳定占位)
    - `useEffect(() => { setState(load()); setReady(true) }, [])` 一次性 mount 加载
    - 所有 setter 用 `useCallback` 包装,模式:`(args) => { const next = pure(state, args); if (next.ok === false) return next; setState(next.value || next); save(next.value || next) }`
    - `addStock` / `updateStock` 返回 `Result<Stock, string>`(unwrap pure 函数返回的 nestedResult)
    - `removeSector` 返回 `Result<void, string>`
    - 其他 setter 返回 void / 创建实体
    - **重要**:save 失败的 toast 已经在 `save` 内部处理,hook 不再二次 toast
    - _Requirements: 2.6, 2.7, 2.8, 2.9, 10.1, 10.2, 10.3, 11.1, 11.2_
    - _Design: §Data Flow, §Components and Interfaces / Component 8_

- [x] 2. 视觉系统:CSS tokens + StockChip
  - [x] 2.1 修改 `src/styles.css`,追加 4 个 `--heat-*` token
    - 在 `:root { ... }` 块内追加 `--heat-hot: oklch(0.62 0.22 25); --heat-high: oklch(0.72 0.18 50); --heat-mid: oklch(0.85 0.15 95); --heat-base: var(--border);`
    - 在 `.dark { ... }` 块内追加 `--heat-hot: oklch(0.55 0.22 25); --heat-high: oklch(0.62 0.18 50); --heat-mid: oklch(0.72 0.15 95); --heat-base: var(--border);`
    - **不**修改任何现有 CSS 变量、规则、@layer 顺序
    - _Requirements: 4.1, 4.6, 13.2_
    - _Design: §Heat Style Tokens_

  - [x] 2.2 新建 `src/components/sector-watch/StockChip.tsx`
    - props 见 design §Component 4 的 `StockChipProps`
    - 视觉样式按 §Heat Style Tokens 表对应 `bg/text/border` 和 `Flame` 图标:
      - `hot`:`background: var(--heat-hot); color: #fff; border: none;` + 左侧 `<Flame size={14} />`(`lucide-react`)
      - `high`:`background: var(--heat-high); color: #fff; border: none;`
      - `mid`:`background: var(--heat-mid); color: var(--foreground);`
      - `base`:`background: transparent; color: var(--muted-foreground); border: 1px solid var(--border);`
    - 主体内容:大写 ticker(`<span className="font-mono text-sm font-semibold">{stock.ticker}</span>`)
    - 包 shadcn `Popover`:hover 与触屏长按(`onPointerDown` + `setTimeout(500)`,`onPointerUp` / `onPointerLeave` 清掉 timer)触发 popover 展示 `stock.name ?? stock.ticker`
    - 单击主体(短按、不触发长按)触发 `onClick`
    - `aria-label` = `${ticker}${name ? " - " + name : ""}`
    - 单行不换行(`whitespace-nowrap`),整体 `inline-flex items-center gap-1 px-2 py-1 rounded-md`
    - _Requirements: 4.2, 4.3, 4.4, 4.5, 4.6, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_
    - _Design: §Components and Interfaces / Component 4_

- [x] 3. 视觉系统:SectorBlock + GroupBar(纯展示组件)
  - [x] 3.1 新建 `src/components/sector-watch/SectorBlock.tsx`
    - props 见 design §Component 3 的 `SectorBlockProps`
    - 顶部:赛道名 + 可选 builtin badge(`shadcn/Badge` `variant="secondary"`,文案「内置」,size 小,仅在 `sector.builtin === true` 时渲染;由于 open question §5 倾向不展示,本任务**先不**渲染 badge,留 prop 钩子)
    - 内容区:`flex flex-wrap gap-2`,渲染 `stocks.map(s => <StockChip stock={s} onClick={() => onEditStock(s.id)} />)`
    - **空赛道**(`stocks.length === 0`):渲染 `<button>` 占位,文案 `[+ 添加股票]`,`onClick={() => onAddStock(sector.id)}`,样式与 chip 协调(`border-dashed`)
    - 不渲染赛道删除/改名/移动按钮(那些在 `SectorEditDialog`)
    - `onMoveSector` prop 在 SectorBlock 内不消费(由 SectorEditDialog 用),保留签名
    - _Requirements: 5.3, 5.4, 6.1, 6.2_
    - _Design: §Components and Interfaces / Component 3_

  - [x] 3.2 新建 `src/components/sector-watch/GroupBar.tsx`
    - props 见 design §Component 2 的 `GroupBarProps`
    - 横向 `flex items-center gap-2 overflow-x-auto`
    - 渲染顺序:**`Group_All` 永远第一个**(用 `groups.find(g => g.id === "all")` 单独拿出,后接 `groups.filter(g => g.id !== "all")` 按数组顺序)
    - 每个 group 渲染为 chip 按钮(`shadcn/Button` `variant={activeGroupId === g.id ? "default" : "outline"}` `size="sm"`),文案为 `g.name`
    - 非 builtin group 在 chip 后面紧跟一个小图标按钮(`Pencil` `size={12}`),`onClick={(e) => { e.stopPropagation(); onEditGroup(g.id) }}`,`Group_All` 不渲染笔图标
    - 末尾固定 `<Button variant="ghost" size="sm" onClick={onCreateGroup}><Plus /> 新建分组</Button>`
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5_
    - _Design: §Components and Interfaces / Component 2_

- [x] 4. 三个表单 Dialog(react-hook-form + zod)
  - [x] 4.1 新建 `src/components/sector-watch/StockEditDialog.tsx`
    - props 见 design §Component 5 的 `StockEditDialogProps`
    - shadcn `Dialog` + `Form`(`react-hook-form` + `zod`)
    - schema(zod):
      - `ticker`: `z.string().min(1, "ticker 不能为空").max(10, "ticker 过长").transform(s => s.trim().toUpperCase()).refine(t => !existingTickers.includes(t) || (mode === "edit" && stock?.ticker === t), { message: "ticker 已存在" })`
      - `name`: `z.string().max(64).optional()`
      - `sectorId`: `z.string().refine(id => sectors.some(s => s.id === id), { message: "请选择有效赛道" })`
      - `heat`: `z.enum(["hot","high","mid","base"])`,默认 `"base"`
    - 字段 UI:
      - Ticker:`<Input>`,onChange 不立即大写(避免 caret 跳动),提交时由 zod transform 处理
      - 公司名:`<Input>`,可空
      - 赛道:`<Select>` 列出 `sectors` + 末尾固定 `+ 新建赛道` 选项;选择该选项时显示一个 inline `<Input>` 输入名 + 按钮,点确认 → `onCreateSector(name)` → 拿到 newId → `form.setValue("sectorId", newId)`
      - 热度:**4 个色块按钮**,每个按钮的 `style.background` 与 chip 配色一致(WYSIWYG),`aria-pressed` 标识当前选中(R4.7)
    - 校验失败 → 顶部 `<Alert variant="destructive">{errors.message}</Alert>`,Dialog 不关闭、不调 store、不弹 toast
    - mode=edit 时底部 `<Button variant="destructive">删除股票</Button>` → 弹 `<AlertDialog>` 二次确认 → confirm → `onRemove(stock.id)` → 关闭 dialog
    - 提交:`onSubmit(StockFormValues) → onClose()`(由 SectorWatchView 调 hook)
    - _Requirements: 4.7, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 11.3_
    - _Design: §Components and Interfaces / Component 5_

  - [x] 4.2 新建 `src/components/sector-watch/SectorEditDialog.tsx`
    - props 见 design §Component 6 的 `SectorEditDialogProps`
    - shadcn `Dialog`,内容 = 一个赛道列表 + 底部「+ 新建赛道」inline 输入
    - 列表行(按 `sector.order` 升序):
      - 左:可编辑 `<Input>` 显示 `sector.name`,失焦或 Enter 触发 `onRename(id, value)`(本地校验 trim 非空 + 长度 ≤ 64,失败弹同行内联错误)
      - 中:builtin badge(若 `sector.builtin`)
      - 右:`↑` `↓` 按钮(首行 ↑ disabled,末行 ↓ disabled)→ `onMove(id, dir)`
      - 右:`<Button variant="ghost" size="icon"><Trash2 /></Button>` → 进入"删除模式":
        - 若 `stocks.filter(s.sectorId === id).length === 0` → 直接弹 `<AlertDialog>` 二次确认 → confirm → `onRemove(id, { strategy: "delete-empty" })`
        - 否则展开行内策略选择器(radio):
          - ① "移到目标赛道" + `<Select>`(选项 = 其他 sectors 排除自身)
          - ② "连同股票一起删除"
        - 「确认删除」按钮 disabled 直到选定策略;点击 → `onRemove(id, { strategy: "move", targetSectorId } | { strategy: "cascade" })`(同样可走二次确认)
    - 底部 inline `<Input placeholder="新赛道名">` + Enter 或 `[+]` 按钮 → `onCreate(name)`,失败弹错误
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 11.3, 11.4_
    - _Design: §Components and Interfaces / Component 6, §Sequence Diagrams / 删除赛道流程_

  - [x] 4.3 新建 `src/components/sector-watch/GroupEditDialog.tsx`
    - props 见 design §Component 7 的 `GroupEditDialogProps`
    - shadcn `Dialog` + `Form`(`react-hook-form` + `zod`)
    - schema(zod):
      - `name`: `z.string().min(1, "分组名不能为空").max(64).refine(...)`(校验非 builtin 组之间不重名;edit 模式跳过自身)
      - `tickerIds`: `z.array(z.string())`(允许暂存悬空 id;读取时由 INV-3 派生层过滤)
    - 字段 UI:
      - 分组名:`<Input>`
      - 「包含的股票」:**按 sector 分桶展示**,每个 sector 一组 collapsible(默认展开),内含该 sector 下所有 stock 的 `<Checkbox>` + chip 预览(可调用 `<StockChip>` 但禁用 onClick,纯展示)
    - 若 `group.builtin === true`(即 `Group_All`,理论上 UI 路径不会触发,但兜底):所有 input 与 button `disabled={true}`,**不**显示「删除分组」按钮
    - mode=edit 且非 builtin:底部 `<Button variant="destructive">删除分组</Button>` → `<AlertDialog>` 二次确认 → `onRemove(group.id)` → 关闭
    - 提交:`onSubmit({ name, tickerIds })`
    - _Requirements: 8.5, 8.6, 8.7, 8.8, 8.9, 8.10, 11.3_
    - _Design: §Components and Interfaces / Component 7_

- [x] 5. 容器组件:SectorWatchView
  - [x] 5.1 新建 `src/components/sector-watch/SectorWatchView.tsx`
    - 唯一调用 `useSectorWatch()` 的位置
    - **`ready === false` → return null**(R10.3 SSR/hydration 安全)
    - 局部 state:
      - `editingStockId: string | null`(打开 StockEditDialog mode=edit)
      - `creatingForSector: string | null`(打开 StockEditDialog mode=create + presetSectorId)
      - `sectorDialogOpen: boolean`
      - `groupDialogState: { mode: "create" } | { mode: "edit", groupId: string } | null`
    - `useMemo` 派生:
      - `visibleStockIds`: 见 design §Example Usage / requirements §Req 5.1
      - `groupedBySector: Map<sectorId, Stock[]>`: 见 design §Example Usage / requirements §Req 5.2(排序谓词带 `{ sensitivity: "variant" }`)
      - 依赖数组 `[ready, state.activeGroupId, state.stocks, state.groups]`
    - 工具栏:`<GroupBar />` + 一行按钮(「+ 新增股票」 / 「管理赛道」 / 当前 active group 名展示)
    - 主区:`state.sectors.sort((a,b) => a.order - b.order).map(sector => <SectorBlock sector stocks={groupedBySector.get(sector.id) ?? []} ... />)`
    - 空赛道仍渲染 `<SectorBlock>`(R5.4)
    - 挂载三个 dialog,所有 onSubmit 都通过本组件转发到 hook,然后 dialog 关闭
    - _Requirements: 1.4, 1.5, 5.1, 5.2, 5.3, 5.4, 5.5, 6.1, 6.2, 8.1, 10.3, 15.2_
    - _Design: §Architecture, §Data Flow, §Example Usage_

- [x] 6. 路由接入:Tabs 改造
  - [x] 6.1 修改 `src/routes/index.tsx`,在 header 之后嵌入 `Tabs`
    - 新增 import:`import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";` 和 `import { SectorWatchView } from "@/components/sector-watch/SectorWatchView";`
    - 把现有 `{ready && (<>...</>)}` 块内 `<SummaryCards>` + 4 个 CategorySection 网格 + `<AllocationSection>` + `<AllItemsSection>` + footer **整体**保留,但用 `<TabsContent value="finance">` 包裹(footer 视情况留在 finance tab 内或保持在 Tabs 外;倾向**留在 finance tab 内**因为它显示「资金看板」相关汇率信息)
    - 在 `header` 与 finance content 之间插入:
      ```tsx
      <Tabs defaultValue="finance" className="mt-4">
        <TabsList>
          <TabsTrigger value="finance">资金看板</TabsTrigger>
          <TabsTrigger value="sectors">赛道地图</TabsTrigger>
        </TabsList>
        <TabsContent value="finance"> {/* 现有内容原样 */} </TabsContent>
        <TabsContent value="sectors">
          <SectorWatchView />
        </TabsContent>
      </Tabs>
      ```
    - **不**改 header(标题、ExchangeRateSettings、ExportMenu、历史/预览 Link)、`<Toaster />`、`ready` 守卫顺序;不引入新的 import 别名;header 与 footer 仍包在 `{ready && (...)}` 守卫内的现有位置
    - 验收:Tab 默认 `finance`;切到 `sectors` 后 `<SectorWatchView />` mount 触发 seed;切回 finance 时 finance 内容(展开状态、SummaryCards 数据)不丢失(Radix `Tabs` 默认 `mountOnEnter` 行为足够)
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 14.4_
    - _Design: §Architecture (顶层组件树)_

- [x] 7. 检查点:静态检查 + 手动验证
  - Ensure all checks pass; ask the user if questions arise.
  - **本项目无自动化测试**(sp-principles `Evidence over claims`),改用静态检查 + 手动冒烟:
    - 运行 `bun run lint`,读取完整输出,确认 0 error;若引入新 warning,逐条评估
    - 运行 `bun run build`,读取完整输出,确认生产构建成功,无 `localStorage is not defined` / `window is not defined` 等 SSR 错误
    - `bun run preview` 打开 `/`,逐项验证:
      - **R1**:首屏默认显示「资金看板」Tab 内容;切到「赛道地图」首次显示 12+3=15 个 builtin 赛道;切回 finance,SummaryCards / 已展开子项 / 滚动位置不丢失
      - **R4 + R12**:NVDA / MSFT / ORCL / IONQ / RKLB / VST / GEV / NVO 显示 `hot` 红色 + `Flame` 图标;AMD / AVGO / GOOG / META / NOW / MU / SMCI / QBTS / RGTI / CRCL / NEE / ETN / RXRX / TEM / SOFI 显示 `high` 橙色;BA / PYPL / FCEL / PLUG / XLE / FLC 显示 `base` 透明 + 边框
      - **R5**:存储 / 端侧 AI/芯片 赛道空,但仍显示标题 + `[+ 添加股票]` 占位;桶内排序 hot 在前
      - **R6**:点 chip → 编辑 dialog;新增 ticker 重复(尝试 NVDA)→ 顶部 Alert 红色提示「ticker 已存在」;`+ 新建赛道` inline 流程 OK
      - **R7**:在「半导体(液冷/PCB)」点删除 → 弹策略选择(因为有 stock);选「移到 [AI 硬件/算力]」 → 确认 → 半导体赛道消失,MU/SMCI/QCOM/INTC 出现在 AI 硬件/算力下;再次新建一个空赛道 + 直接删除 → 走 `delete-empty` 路径(可二次确认)
      - **R8**:新建分组「watchlist-A」,勾选 NVDA + MSFT + AAPL(若已加),保存 → 切换 group 后只看到这 3 个;改这 3 个的 heat → 全部 group 视图同步更新(过滤器视图证据);删除 NVDA → 该 group 自动剔除(INV-5 证据)
      - **R9**:hover NVDA chip → popover 显示 NVIDIA(若 seed 写了 name)或 NVDA(fallback);触屏环境长按 ≥500ms 触发同样 popover
      - **R10**:reload 页面后状态从 localStorage 恢复;打开 devtools 在 SSR 环境无报错
      - **R11**:devtools console 模拟 `localStorage.setItem` 抛 QuotaExceededError → 看到 sonner toast「赛道地图保存失败」+ `console.warn`
      - **R14**:确认 `useFinance` / `useSnapshots` 路径无新增 import,资金看板状态完全独立
  - 任一项不符 → 回到对应任务定位根因再修,不打补丁

## Notes

- 本轮**不**引入测试框架(YAGNI);Correctness Properties 由 TypeScript 严格类型 + `assertInvariants` 运行时校验 + 纯函数姿态保证;未来引入 vitest + fast-check 时,§Req 3 中 INV-1/2/4/5/8 + PROP-Heat-Order/Tiebreak 可直接转成 property tests
- 任务 1.1~1.7 全部写入同一个文件 `sector-watch-store.ts`,在 dependency graph 中必须串行,避免写入冲突
- 任务 4.1~4.3 是三个独立 dialog 文件,可并行
- Open Questions(requirements §Open Questions)在本期**不**消化:
  - `XE` 不写入 seed
  - 长按阈值 500ms 是参考值,实现期可微调
  - `note` 字段不暴露 UI(类型保留)
  - `moveSector` 选「相邻交换 order」最简实现(任务 1.5)
  - `sector.builtin` 不渲染 badge(任务 3.1 中保留 prop 钩子,UI 端不展示)

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["1.4", "1.5", "1.6"] },
    { "id": 3, "tasks": ["1.7"] },
    { "id": 4, "tasks": ["2.1", "2.2"] },
    { "id": 5, "tasks": ["3.1", "3.2", "4.1", "4.2", "4.3"] },
    { "id": 6, "tasks": ["5.1"] },
    { "id": 7, "tasks": ["6.1"] },
    { "id": 8, "tasks": ["7"] }
  ]
}
```

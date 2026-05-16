# Implementation Plan: 项目图标（item-icons）

## Overview

按「纯逻辑 → 静态数据 → 匹配算法 → 数据模型增量 → 展示组件 → 选择器 → 集成点 → 快照兜底 → 验收」自底向上逐层推进。每个 sub-task 独立可 diff、独立可 lint、独立可验证，杜绝「实现整个 X」级粗粒度工作。

- 语言：TypeScript 5.8 strict；React 19 + TanStack Start（SSR 路径须安全）
- 代码风格：双引号、尾逗号、100 列、`@/` 别名、英文注释、中文 UI 文案
- **不引入任何新 npm 依赖**（design Decision #1，Requirement 9.5）
- **不新增 localStorage key**（Requirement 9.3）
- **不改动 `SnapshotItem` 字段**（Requirement 10.3）
- 本项目当前**无测试框架**；tasks 9、10 之外的一切 PBT / 自动化测试落地集中在**任务 11（可选，独立 opt-in 章节）**，主线完成不依赖它
- 每个 task 默认的最小验证姿态：涉及代码改动后 `bun run lint` 通过 + `bun run build` 通过；组件类改动额外打开 `bun run dev` 目视一眼；纯类型 / 静态数据类改动只需 build 通过

## Task Dependency Graph (Mermaid)

```mermaid
graph LR
  %% Wave 0: 基础
  T11[1.1 types.ts] --> T31[3.1 index.ts 桶]
  T12[1.2 tone.ts] --> T21[2.1 generic.ts]
  T12 --> T22[2.2 banks.ts]
  T12 --> T23[2.3 payments.ts]
  T12 --> T24[2.4 crypto.ts]
  T12 --> T25[2.5 stocks.ts]
  T13[1.3 normalize.ts] --> T41[4.1 matcher.ts]

  %% Wave 1: Catalog 5 组
  T11 --> T21
  T11 --> T22
  T11 --> T23
  T11 --> T24
  T11 --> T25

  %% Wave 2: Registry 桶
  T21 --> T31
  T22 --> T31
  T23 --> T31
  T24 --> T31
  T25 --> T31

  %% Wave 3: Matcher
  T31 --> T41

  %% Wave 4: finance-store Item.icon 字段
  T51[5.1 Item.icon 类型 + normalizeIcon]
  T51 --> T52[5.2 load / v1 迁移 / replaceAll 规范化]
  T52 --> T53[5.3 save 删 undefined icon 键]

  %% Wave 5: ItemIcon 渲染组件
  T31 --> T61[6.1 resolveEntry + InitialAvatar]
  T41 --> T61
  T61 --> T62[6.2 IconErrorBoundary warn once]
  T62 --> T63[6.3 ItemIcon 外壳 + a11y + 尺寸]

  %% Wave 6: IconPicker
  T31 --> T71[7.1 Popover 骨架 + 搜索 + 自动匹配]
  T13 --> T71
  T63 --> T71
  T71 --> T72[7.2 分组 grid + 选中高亮]
  T72 --> T73[7.3 2D 键盘网格导航]

  %% Wave 7: 三处集成
  T63 --> T81[8.1 TreeRow 插入 ItemIcon]
  T63 --> T82[8.2 AddRow 实时预览]
  T73 --> T83[8.3 EditRow 接入 IconPicker + iconDraft]
  T53 --> T83

  T63 --> T91[9.1 AllTreeRow 插入 ItemIcon]

  T63 --> T101[10.1 DiffItems 圆点替换为 ItemIcon]

  %% Wave 8: 最终验收
  T83 --> T121[12.1 Bundle 体积 + 依赖零新增检查]
  T91 --> T121
  T101 --> T121
  T121 --> T122[12.2 SSR import smoke check]
  T122 --> T123[12.3 grep 外部 URL / 新增 localStorage key]
  T123 --> T124[12.4 手工验收清单]
```

## Tasks

- [ ] 1. 基础类型与 tokens（`src/lib/item-icons/` 下新建 3 个文件）
  - [ ] 1.1 新建 `src/lib/item-icons/types.ts`
    - 导出 `IconCategory` 联合类型：`"generic" | "bank" | "payment" | "crypto" | "stock"`
    - 导出 `IconEntry` 接口：`{ id: string; displayName: string; aliases: string[]; tone: string; category: IconCategory; render: (props: { size: number }) => ReactNode }`
    - 导出 `IconGroup` 接口：`{ id: IconCategory; label: string; entries: IconEntry[] }`
    - 文件只导出类型；顶层不写任何可执行逻辑，保证 SSR 顶层可 import
    - _Requirements: 2.1, 2.8_
    - _Design: §4.1_

  - [ ] 1.2 新建 `src/lib/item-icons/tone.ts`
    - 按 design §11 的表格照抄 30 个 oklch 常量：4 大分类（CASH / INVESTMENT / FROZEN / LIABILITY）+ 5 个银行家族（RED / BLUE / GREEN / ORANGE / PURPLE）+ 4 个支付 + 6 个加密 + 8 个美股
    - 所有常量均为 `export const`，字符串字面量
    - 禁止 JS 侧运行时特性检测，只把颜色当普通 CSS 值传下去（Requirement 8.3）
    - _Requirements: 8.3_
    - _Design: §11_

  - [ ] 1.3 新建 `src/lib/item-icons/normalize.ts`
    - 导出 `normalizeName(raw: string): string`，管线：`NFKC` → `toLowerCase` → `replace(/[\s\p{P}]+/gu, "")` → `trim`
    - 纯函数、无副作用、SSR 安全；不访问 `window / Date.now / Math.random`
    - 文件顶层无任何 IIFE / 可执行代码
    - _Requirements: 3.1, 3.2_
    - _Design: §6.2, Decision #7_

- [ ] 2. Icon Catalog（`src/lib/item-icons/catalog/` 下 5 个组文件）
  - [ ] 2.1 新建 `catalog/generic.ts`
    - 导出 `GENERIC_ICONS: IconEntry[]`，至少 10 条：`generic-cash / generic-investment / generic-frozen / generic-liability / generic-stock / generic-crypto / generic-bank / generic-fund / generic-realestate / generic-gold`
    - 每条 `render` 使用 `lucide-react` 已有组件（`Wallet / TrendingUp / Snowflake / CreditCard / LineChart / Bitcoin / Landmark / PieChart / Home / Coins`），调用方式 `<Wallet size={size} aria-hidden="true" />`
    - `tone`：`generic-cash/investment/frozen/liability` 直接取 `tone.ts` 对应 4 大分类常量；其余 6 条按视觉合理性从 `tone.ts` 已有常量中选取（禁止新增颜色常量）
    - 每条 `aliases` 至少包含一个中文词和一个英文词（如 `generic-cash` 含 `"cash" / "现金" / "钱包"`）
    - _Requirements: 2.6, 2.7, 2.8_
    - _Design: §5.3_

  - [ ] 2.2 新建 `catalog/banks.ts`
    - 导出 `BANK_ICONS: IconEntry[]`，严格 17 条：`icbc / ccb / abc / boc / bocom / cmb / spdb / pingan / cmbc / ceb / cib / citic / hxb / gdb / psbc / bob / nbcb`
    - 每条 `render` 返回内联 `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8}>…</svg>`，内容 = 共享 `Landmark` 几何（罗马柱 + 台阶）+ 居中叠加一个该行汉字（如 `工 / 建 / 农 / 中 / 交 / 招 / 浦 / 平 / 民 / 光 / 兴 / 信 / 华 / 广 / 邮 / 京 / 宁`），单图 ≤300 bytes
    - `tone` 从 `tone.ts` 的 5 个 `TONE_BANK_*` 常量中挑（不新增），按 design §11 备注粗归类
    - `aliases` 每条至少含：官方全称 + 常见简称 + 英文缩写（如 `cmb.aliases = ["招商银行","招行","cmb","china merchants"]`，照抄 design §6.6 表）
    - _Requirements: 2.2, 3.4_
    - _Design: §5.2, §6.6_

  - [ ] 2.3 新建 `catalog/payments.ts`
    - 导出 `PAYMENT_ICONS: IconEntry[]`，严格 4 条：`wechat / alipay / unionpay / paypal`
    - 每条 `render` 返回内联 SVG（`wechat` 对话气泡、`alipay` 支字、`unionpay` 方块、`paypal` 双 P），`fill="currentColor"` 或 `stroke="currentColor"`
    - `tone` 分别用 `TONE_WECHAT / TONE_ALIPAY / TONE_UNIONPAY / TONE_PAYPAL`
    - `aliases`：`wechat` 含 `"微信","微信支付","wechat","wechat pay","wxpay"`；`alipay` 含 `"支付宝","alipay","ali pay"`；`unionpay` 含 `"云闪付","银联","unionpay","cup"`；`paypal` 含 `"paypal","贝宝"`
    - _Requirements: 2.3, 3.5, 3.6_
    - _Design: §5.2, §6.6_

  - [ ] 2.4 新建 `catalog/crypto.ts`
    - 导出 `CRYPTO_ICONS: IconEntry[]`，严格 6 条：`btc / eth / usdt / usdc / bnb / sol`
    - 每条 `render` 返回内联 SVG（圆形底 + 字符标识：₿ / Ξ / ₮ / $ / B / S 等以 SVG path 呈现），`aria-hidden="true"`
    - `tone` 分别用 `TONE_BTC / TONE_ETH / TONE_USDT / TONE_USDC / TONE_BNB / TONE_SOL`
    - `aliases`：照抄 design §6.6 表（如 `btc` 含 `"比特币","bitcoin","btc","₿"`；`eth` 含 `"以太坊","以太币","ethereum","eth","ether"`）
    - _Requirements: 2.4, 3.7, 3.8_
    - _Design: §5.2, §6.6_

  - [ ] 2.5 新建 `catalog/stocks.ts`
    - 导出 `STOCK_ICONS: IconEntry[]`，严格 8 条：`apple / microsoft / google / amazon / meta / tesla / nvidia / brk`
    - 每条 `render` 返回内联 SVG（圆形 + 大写首字母字标：A / M / G / A / M / T / N / B），`fill="currentColor"` 或用 `<text>`
    - `tone` 分别用 `TONE_APPLE / TONE_MICROSOFT / TONE_GOOGLE / TONE_AMAZON / TONE_META / TONE_TESLA / TONE_NVIDIA / TONE_BRK`
    - `aliases` 三元组齐全：品牌英文名 + 中文译名 + 股票代码（如 `apple` 含 `"apple","苹果","aapl"`；`google` 额外含 `"alphabet","googl","goog"`；`brk` 含 `"berkshire","berkshire hathaway","伯克希尔","brk","brka","brkb"`）
    - _Requirements: 2.5, 3.9_
    - _Design: §5.2, §6.6_

- [ ] 3. Registry 桶接口
  - [ ] 3.1 新建 `src/lib/item-icons/index.ts`
    - 按 `[...GENERIC_ICONS, ...BANK_ICONS, ...PAYMENT_ICONS, ...CRYPTO_ICONS, ...STOCK_ICONS]` 顺序合并成 `export const ITEM_ICONS: readonly IconEntry[]`
    - 导出 `ICON_GROUPS: readonly IconGroup[]`，5 组标签：通用 / 银行 / 支付 / 加密货币 / 美股（顺序即合并顺序）
    - 构建模块级 `const BY_ID = new Map<string, IconEntry>(ITEM_ICONS.map(e => [e.id, e]))`，导出 `getIconById(id: string): IconEntry | undefined`
    - 从 `./matcher` re-export `matchIcon`（直到 4.1 完成前允许暂时注释，见 4.1 verification；本 task 可先 stub 一个 `throw` 版以便编译通过，但须在 task 4.1 之前避免生产 import）
    - 从 `./types` re-export `IconEntry / IconGroup / IconCategory`
    - **开发期断言**：用 `if (process.env.NODE_ENV !== "production") { ... }` 包裹重复 id 检查，命中即 `throw new Error("[item-icons] duplicate id: "+id)`
    - _Requirements: 2.1, 2.9, 2.10_
    - _Design: §5.1_

- [ ] 4. matchIcon 算法
  - [ ] 4.1 新建 `src/lib/item-icons/matcher.ts`
    - 导入 `Category`（来自 `@/lib/finance-store`，且 5.1 之前 `Category` 已存在，无依赖冲突）、`ITEM_ICONS`、`normalizeName`
    - 模块加载时一次性构建两个索引：
      - `EXACT_MAP = new Map<string, IconEntry>()`：按 `[...GENERIC_ICONS, ...BANK_ICONS, ...PAYMENT_ICONS, ...CRYPTO_ICONS, ...STOCK_ICONS]` 顺序 first-win 填入 `normalizeName(displayName)` 与 `normalizeName(alias)` 两类 key
      - `ALIASES_SORTED: Array<{ norm: string; entry: IconEntry }>`：收集所有 (displayName + aliases) normalize 后的非空串，按 norm 长度降序排序
    - 导出纯函数 `matchIcon(name: string, category: Category): string`：
      1. `norm = normalizeName(name)`
      2. 若 `norm.length === 0` → `return GENERIC_FOR[category]`
      3. 查 `EXACT_MAP.get(norm)` → 命中 return
      4. 线性扫 `ALIASES_SORTED`：若 `norm.includes(a.norm) || a.norm.includes(norm)` → return `a.entry.id`
      5. fallback → `return GENERIC_FOR[category]`
    - `const GENERIC_FOR: Record<Category, string> = { cash: "generic-cash", investment: "generic-investment", frozen: "generic-frozen", liability: "generic-liability" }`
    - 严格无副作用：不 `console` / 不 `throw`（生产态）/ 不 `Date.now` / 不 `Math.random`
    - _Requirements: 3.1, 3.2, 3.3, 3.10, 3.11, 3.12, 3.13_
    - _Design: §6.1–§6.5, Decision #6, #11_

- [ ] 5. `finance-store.ts` 扩展 Item.icon 字段（向后兼容）
  - [ ] 5.1 `Item` 接口新增可选字段 + `normalizeIcon` helper
    - 在 `src/lib/finance-store.ts` 的 `Item` 接口追加 `icon?: string`，位置：`children?` 之后（保持既有字段顺序）
    - 同文件新增私有 helper `function normalizeIcon(raw: unknown): string | undefined`：非字符串 → `undefined`；字符串 trim 后为空 → `undefined`；否则返回 trim 后的字符串
    - 不改动 `useFinance` / `add` / `update` / `remove` / `replaceAll` / `buildSnapshot` / `SnapshotItem` 的任何签名
    - _Requirements: 1.1, 1.7, 10.1, 10.3_
    - _Design: §3.1, §3.2_

  - [ ] 5.2 `load()` / v1 迁移 / `replaceAll()` 的 icon 规范化（纯读不回写）
    - `load()`：`JSON.parse(raw)` 后遍历 items，把每条 `i.icon = normalizeIcon(i.icon)`；**不**主动触发 `save()`（Requirement 1.4）
    - v1 → v2 迁移分支内每条新增 `icon: undefined`（不是空串、不是 null）
    - `replaceAll(next)` 在现有清洗逻辑中追加 `icon: normalizeIcon(i.icon)`（Requirement 1.5）
    - `seed()` / 初始数据不写 `icon` 字段
    - _Requirements: 1.4, 1.5, 1.7_
    - _Design: §3.2_

  - [ ] 5.3 `save()` 序列化时删除 `icon === undefined` 的键
    - 在 `save(items)` 原有展开逻辑 `const { children, ...rest } = item` 之后，判断：`if (rest.icon === undefined) delete rest.icon`
    - 目的：配合 `JSON.stringify` 原生对 `undefined` 值省略属性的行为，确保导出 / localStorage 中永远不会出现 `"icon": null` 或 `"icon": ""`（Requirement 1.6）
    - 不引入 `JSON.stringify` 的 replacer 参数；删键方式最小侵入
    - _Requirements: 1.6, 10.2_
    - _Design: §3.2, §10_

- [ ] 6. `<ItemIcon>` 渲染组件（`src/components/finance/ItemIcon.tsx`）
  - [ ] 6.1 `resolveEntry` + `InitialAvatar` 私有实现
    - 新建文件，内部定义 `function resolveEntry({ name, category, icon }): IconEntry`：
      - 若 `icon` 是字符串且 `getIconById(icon)` 命中 → 返回该 entry
      - 否则 `return getIconById(matchIcon(name, category))!`（matcher 已保证 id 存在，见 task 4.1）
    - 内部定义 `function InitialAvatar({ name, category, size })`：
      - `trimmed = name.trim()` 为空 → 渲染 `<HelpCircle size={Math.round(size * 0.66)} aria-hidden="true" />`
      - 否则 `first = [...trimmed][0]`（用 `Array.from` 正确处理代理对 / emoji）
      - ASCII 字母 → `toUpperCase`，否则原样；字符用 `<span aria-hidden="true" className="font-semibold text-[0.7em]" style={{ color: tone }}>{letter}</span>`
      - `tone = CATEGORY_META[category].tone`（从 `@/lib/finance-store` re-import 或从常量对象复制——取决于 finance-store 是否导出；若未导出则在本组件内内联同值常量表并注释「保持与 finance-store 同步」，但优先使用 finance-store 的导出）
    - _Requirements: 7.4, 7.5, 7.6_
    - _Design: §7.3, §7.5_

  - [ ] 6.2 `IconErrorBoundary` + 单次 warn 去重
    - 同文件定义 class component `IconErrorBoundary`：`props: { entryId: string; fallback: ReactNode }`
    - 模块级 `const warnedIds = new Set<string>()`
    - `componentDidCatch(error)`：`if (!warnedIds.has(entryId)) { warnedIds.add(entryId); console.warn("[item-icons] render failed:", entryId, error); }`
    - `state.hasError` 时返回 `props.fallback`
    - 保持 SSR 兼容：`componentDidCatch` 本身在服务端渲染路径下不会触发；只要 `render()` 同步返回 JSX 即可
    - _Requirements: 7.3_
    - _Design: §7.4, Decision #8_

  - [ ] 6.3 `<ItemIcon>` 外壳 + 尺寸 + 可访问性 + tone 分叉
    - 导出 `export interface ItemIconProps { name: string; category: Category; icon?: string; size?: number; className?: string }`；`size` 默认 `24`
    - 外层 `<span role="img" aria-label={entry.displayName} className={cn("inline-flex items-center justify-center rounded-lg shrink-0", className)} style={{ width: size, height: size, background: `color-mix(in oklab, ${tone} 14%, transparent)`, color: tone }}>`
    - `tone` 分叉：`entry.category === "generic"` → `tone = CATEGORY_META[category].tone`；否则 → `tone = entry.tone`（Requirement 5.4, 5.5）
    - 内部 `<IconErrorBoundary entryId={entry.id} fallback={<InitialAvatar name category size />}>{entry.render({ size: Math.round(size * 0.66) })}</IconErrorBoundary>`
    - 图标本体 `<svg>` 由各 render 内部已加 `aria-hidden="true"`（task 2.2–2.5 保证）；组件自身不再重复设置
    - 用 `cn` 合并 className（`@/lib/utils`）
    - _Requirements: 2.10, 5.1, 5.4, 5.5, 5.6, 7.1, 7.3, 8.1, 8.2_
    - _Design: §7.1–§7.6_

- [ ] 7. `<IconPicker>` 选择器（`src/components/finance/IconPicker.tsx`）
  - [ ] 7.1 Popover 骨架 + 搜索框 + 「自动匹配」顶部按钮
    - 新建文件，导出 `IconPicker({ value, name, category, onChange })`，props 类型按 design §8.2 严格复制
    - 用 `@/components/ui/popover`（已有 shadcn）：trigger 是 `<Button variant="outline" size="sm">`，按钮内容 = 当前 `<ItemIcon size=24 name category icon={value} />` + `<ChevronDown />`
    - Popover 内容：顶部 `<Input autoFocus>`（来自 `@/components/ui/input`），`rawQuery` state + 受控 onChange
    - 搜索过滤函数：`const query = normalizeName(rawQuery); const filter = (e: IconEntry) => query.length === 0 || normalizeName(e.displayName).includes(query) || e.aliases.some(a => normalizeName(a).includes(query))`
    - 搜索框下方固定一行「自动匹配」按钮：点击 → `onChange(undefined)` + 关闭 Popover；若 `value === undefined` 则按钮 `ring-2 ring-primary` 高亮
    - 预览图标使用 `<ItemIcon name category icon={undefined} size={20} />` 放在「自动匹配」按钮内左侧
    - _Requirements: 4.1, 4.2, 4.3, 4.5_
    - _Design: §8.1, §8.3, Decision #9_

  - [ ] 7.2 分组 grid 渲染 + 当前选中高亮
    - 遍历 `ICON_GROUPS`，每组渲染一个带 `<h4 className="text-xs text-muted-foreground">{group.label}</h4>` 标题的 section
    - section 内 `grid grid-cols-5 sm:grid-cols-6 md:grid-cols-8 gap-1.5`，每格 40×40 的 `<button type="button">`，内部渲染 `<ItemIcon size=20 name category icon={entry.id} />`
    - 当前组中经 `filter(entry)` 为 `false` 的不渲染；整组过滤后为空则整个 section 不渲染
    - 选中态：`value === entry.id` → `ring-2 ring-primary`；hover / focus-visible → `ring-1 ring-ring`
    - 点击 → `onChange(entry.id)` + 关闭 Popover
    - Popover 根节点 `max-w-[calc(100vw-24px)] max-h-[min(60vh,480px)] overflow-y-auto`（移动端安全，见 design §14）
    - _Requirements: 4.2, 4.4, 4.5, 4.6_
    - _Design: §8.1, §8.3, §14_

  - [ ] 7.3 2D 键盘网格导航
    - 每个 entry 按钮加 `data-picker-index={i}`（`i` 是**过滤后可见列表**的线性索引；每次 `rawQuery` 变化时 `useMemo` 重建可见列表）
    - 在 Popover 根节点加单个 `onKeyDown`：
      - `Enter / Space`：若当前焦点在某个 `data-picker-index` 按钮上，触发其 click
      - `ArrowDown / ArrowUp`：焦点上下移动一行（行宽按当前媒体查询推断：CSS 读不到，退而求其次用固定 `8` 作为桌面 grid 宽度，或用 `element.parentElement` 的 `gridTemplateColumns` 长度；实现采用后者，fallback 为 8）
      - `ArrowLeft / ArrowRight`：焦点左右移动一格
      - `Escape`：由 Radix Popover 原生处理，不额外拦截
      - `Tab / Shift+Tab`：不阻止默认行为，自然在搜索框 ⇄ 按钮群之间轮转
    - 首次 `Input` 失焦后按下 `ArrowDown`：焦点跳到第一个可见按钮
    - _Requirements: 4.2, 4.4_
    - _Design: §8.4_

- [ ] 8. `CategorySection` 集成（编辑 `src/components/finance/CategorySection.tsx`）
  - [ ] 8.1 `TreeRow` 在 chevron 之后、名字之前插入 `<ItemIcon>`
    - import `ItemIcon`
    - 在 `hasChildren ? <ChevronDown/> : <span className="w-5" />` 之后、项目名 `<div>` 之前插入：
      ```tsx
      <ItemIcon
        name={item.name}
        category={item.category}
        icon={item.icon}
        size={depth === 0 ? 24 : 20}
        className="mr-1"
      />
      ```
    - 不改动项目名、更新时间、金额、操作按钮的水平顺序与样式（Requirement 5.7）
    - _Requirements: 5.1, 5.2, 5.3, 5.6, 5.7_
    - _Design: §9.1_

  - [ ] 8.2 `AddRow` 输入框左侧实时预览图标（auto 模式）
    - 在 `AddRow` 组件的 name `<Input>` **之前**插入 `<ItemIcon size={20} name={nameDraft} category={category} icon={undefined} className="mr-1" />`
    - 该预览仅消费当前 name / category 的 state，不参与 `onAdd` 的任何 payload（Requirement 4.7）
    - name 为空时预览会自动走 `matchIcon` → `GENERIC_FOR[category]`，展现的是 Generic_Icon；与 Requirement 3.13 / 7.1 一致
    - _Requirements: 4.7_
    - _Design: §8.6_

  - [ ] 8.3 `EditRow` 接入 `IconPicker` + `iconDraft` state
    - import `IconPicker`
    - 在 `EditRow` 组件里新增 `const [iconDraft, setIconDraft] = useState<string | undefined>(item.icon)`
    - 把 `<IconPicker value={iconDraft} name={nameDraft} category={item.category} onChange={setIconDraft} />` 放在 name `<Input>` **之前**（与 design §8.5 示例完全一致）
    - `save()` 改为 `onUpdate(item.id, { name, amount, currency, icon: iconDraft })`；`iconDraft === undefined` 时**显式**传 undefined（Partial<Item> 下会覆盖原值，实现「回到自动」语义，对齐 Requirement 4.3）
    - 取消（cancel）按钮逻辑不动；重新进入编辑态时 `iconDraft` 由 `item.icon` 初始化（`useEffect` on `item.icon` 或只靠 key 重建 EditRow，择一即可）
    - _Requirements: 4.1, 4.3, 4.4, 10.1, 10.2_
    - _Design: §8.5, Decision #3, #15_

- [ ] 9. `AllItemsSection` 集成（编辑 `src/components/finance/AllItemsSection.tsx`）
  - [ ] 9.1 `AllTreeRow` 插入 `<ItemIcon>`，保持图标 → 名字 → 分类徽标顺序
    - import `ItemIcon`
    - 在 `AllTreeRow` 的展开 / 收起箭头之后、项目名 `<span>` 之前插入：
      ```tsx
      <ItemIcon
        name={item.name}
        category={item.category}
        icon={item.icon}
        size={depth === 0 ? 24 : 20}
        className="mr-1"
      />
      ```
    - 分类徽标 `<span>{meta.label}</span>` 保持原位（项目名之后）；不做任何跨类一致性校验（Requirement 6.2）
    - _Requirements: 6.1, 6.2, 6.3_
    - _Design: §9.2, Decision #14_

- [ ] 10. `DiffItems` 快照兜底（编辑 `src/components/finance/DiffItems.tsx`）
  - [ ] 10.1 把 `ChangeRow` 的 2×2 圆点替换为 20×20 的 `<ItemIcon>`
    - import `ItemIcon`
    - 删除原来的 `<span className="w-2 h-2 rounded-full" style={{background: catTone}} />` 圆点节点
    - 替换为 `<ItemIcon name={c.name} category={c.category} icon={undefined} size={20} />`（强制 auto 模式：`SnapshotItem` 不携带 `icon`，Requirement 10.3）
    - 不修改 `SnapshotItem` / `buildSnapshot` / `diffSnapshots` 任何字段（Requirement 10.3 / 10.4）
    - 对已删除项目（`c.id` 在当前 `items` 不存在）同样走此路径，matcher 保证必有 id 可渲染（Requirement 10.4）
    - _Requirements: 10.3, 10.4_
    - _Design: §9.3_

- [ ] 11. 检查点 — 主线完成，对照 requirements 快速自检
  - 对照 Requirement 1~10 的 EARS clause 逐条自查；跑一遍 `bun run build` + `bun run lint` 确认零错误、零 warning
  - 如发现偏差，回到对应 task 修；不启动任何新 scope
  - Ensure all tests pass, ask the user if questions arise.

- [ ]\* 12. **可选** 自动化测试脚手架（如用户显式要求再启用）

  > 本项目当前无测试框架。本章节仅在用户明确同意「引入 vitest + fast-check 作为 devDependency」后执行；若未同意则永远保持未勾选状态。启用后对应 design §15 Correctness Properties 1–10。
  - [ ]\* 12.1 安装 `vitest` + `fast-check` 到 `devDependencies` 并配置 `vite.config.ts` / `tsconfig`（design §15.2、§15.3）
  - [ ]\* 12.2 `matcher.test.ts`
    - **Property 2**: matchIcon 确定性 + 输出可渲染
    - **Property 3**: catalog 中每条别名都能解析到该 brand entry（非 generic）
    - **Property 4**: 未命中品牌 → `GENERIC_FOR[category]`；空串同样
    - **Validates: Requirements 3.1, 3.2, 3.10, 3.11, 3.12, 3.13**
  - [ ]\* 12.3 `catalog.test.ts`
    - **Property 5**: id 全局唯一 + 每条 entry schema 合法（displayName 非空、aliases 非空字符串数组、tone 以 `"oklch("` 开头、render 是函数、category 在 5 种枚举内）
    - **Validates: Requirements 2.1, 2.9**
  - [ ]\* 12.4 `normalize-icon.test.ts`
    - **Property 6**: `normalizeIcon` 对任意 unknown 输入返回 `string`（非空）或 `undefined`，不抛错
    - **Validates: Requirements 1.5, 1.7**
  - [ ]\* 12.5 `export-json.test.ts`
    - **Property 7**: `JSON.stringify({ exportedAt, rates, items })` 不含 `"icon":null` 或 `"icon":""`；`icon !== undefined` 的条目必出现 `"icon":"<value>"`
    - **Validates: Requirement 1.6**
  - [ ]\* 12.6 `item-icon.test.tsx`（RTL + jsdom）
    - **Property 1**: resolveEntry 决策路径（icon 命中 → 直接；icon miss / undefined → matcher）
    - **Property 8**: render throw → 降级 InitialAvatar + 每 id 只 warn 一次
    - **Property 9**: InitialAvatar 字符派生（ASCII 大写、非 ASCII 原样、空名 → HelpCircle）
    - **Property 10**: `role="img"` + `aria-label` + 所有 `<svg>` 带 `aria-hidden="true"`
    - **Validates: Requirements 1.2, 1.3, 2.10, 6.2, 7.3, 7.4, 7.6, 8.1, 10.4**
  - [ ]\* 12.7 `icon-picker.test.tsx`（RTL）
    - 例子级测试：搜索过滤、`value===undefined` 时「自动匹配」高亮、点选触发 `onChange` 并关闭、键盘 Arrow 在过滤后列表中 2D 移动、Enter / Space 触发选择
    - **Validates: Requirements 4.2, 4.3, 4.4, 4.5, 4.6**

- [ ] 13. 最终验收（无代码改动，纯验证 + 文档级勾选）
  - [ ] 13.1 Bundle 体积 + 零新增依赖检查
    - 先在主线任务 **开始前** `bun run build` 一次，记录 `dist` 目录 gzip 体积作 baseline（可写入临时文本文件，验收后删除）
    - 主线完成后再次 `bun run build`，对比 gzip 增量 ≤120KB（Requirement 9.4）
    - `git diff package.json bun.lock` 应为空（`dependencies` / `devDependencies` / lock 条目无新增），除非用户已同意启用 task 12 的 vitest + fast-check（Requirement 9.5）
    - _Requirements: 9.4, 9.5_
    - _Design: §5.4, Decision #1_

  - [ ] 13.2 SSR smoke check（Node import 无 `window`）
    - `bun run build` 产物中 server bundle 应可被 Node 直接加载；执行 `node -e "import('./dist/server/<entry>.js').then(()=>console.log('ok'))"`（或使用 `wrangler dev --local` 启动一次并目视首屏渲染无 Hydration 警告）
    - 额外直接冒烟：`bun -e "import('./src/lib/item-icons/index.ts').then(m => console.log('icons loaded:', m.ITEM_ICONS.length))"`（bun 支持 TS 直跑）——不应抛任何 `window is not defined` / `document is not defined` 错误
    - _Requirements: 2.8_
    - _Design: §2.2, Decision #11_

  - [ ] 13.3 grep 检查零外部资源 + 零新 localStorage key
    - 在 `src/` 下执行 `rg -n 'https?://' src/lib/item-icons src/components/finance/ItemIcon.tsx src/components/finance/IconPicker.tsx`，命中行数 = 0（注释里也禁止出现）
    - 在 `src/` 下执行 `rg -n 'localStorage' src/lib/item-icons`，命中行数 = 0
    - 在 `src/` 下执行 `rg -n '"finance-dashboard-[a-z-]+"' src/`，输出应与本 spec 开始前一致（无新增 key）
    - _Requirements: 9.1, 9.2, 9.3_
    - _Design: §2.2_

  - [ ] 13.4 手工验收清单（对照 requirements EARS clause）
    - [ ] 旧数据（无 `icon` 字段）打开页面不报错；未做任何编辑时 localStorage 中该字段依旧不存在（R1.4 验证——打开一次页面然后关掉，`localStorage.getItem("finance-dashboard-items-v2")` 不出现 `"icon"`）
    - [ ] 输入 `「招商银行」` / `「招行」` / `「CMB」` 三种写法分别新建 3 个项目，图标都是同一张 `cmb`（R3.2, R3.4）
    - [ ] 输入 `「微信」` / `「wechat pay」` / `「wxpay」` 均得到 `wechat` 图标（R3.5）
    - [ ] 输入 `「比特币」` / `「BTC」` 均得到 `btc` 图标（R3.7）
    - [ ] 输入全角 `「ＡＡＰＬ」`、混入空格 `「A A P L」` 均得到 `apple` 图标（R3.1 normalize）
    - [ ] 编辑一个现金项目手动选 `btc` 图标，在「全部项目」汇总视图中该行同样显示 BTC 图标（R6.1, R6.2）
    - [ ] 在 IconPicker 中选「自动匹配」→ 导出 JSON 检查：该 item 对象无 `icon` 键，且无 `"icon":null` / `"icon":""` 字样（R1.6, R4.3）
    - [ ] DevTools → Network 面板整个会话过滤 XHR / Fetch / Img：0 次与图标相关的请求（R9.1, R9.2）
    - [ ] 暗色模式切换：17 家银行图标的字 + 底对比度肉眼清晰（R8.3, R8.4）
    - [ ] `ComparisonPanel` Diff 视图中，已删除项目一行仍渲染对应图标（R10.4）
    - [ ] 清空一个项目的名字后 AddRow 预览显示分类 Generic_Icon，不空白（R3.13, R7.1）
    - [ ] 在 IconPicker 里键盘操作：Tab 进入搜索框 → ArrowDown 到第一个按钮 → Arrow 方向键移动 → Enter 选中 → Popover 关闭（R4.2）
    - _Requirements: 1.4, 1.6, 3.1, 3.2, 3.4, 3.5, 3.7, 3.13, 4.2, 4.3, 6.1, 6.2, 7.1, 8.3, 8.4, 9.1, 9.2, 10.4_

## Notes

- 任务粒度刻意做到「一个 sub-task = 一次可独立审阅的改动」；避免 task 内跨越两个 concern
- `*` 后缀的任务（**任务 12 整段**）为可选 PBT 脚手架，未经用户显式同意前保持未勾选、不实现（本项目当前无测试框架 + 禁止引入新依赖 `unless` 用户同意例外）
- **Design Decision 锁定**：#1 零新依赖、#2 几何 + 字标、#3 不新增 localStorage key、#4 `icon === undefined` = 自动、#5 快照不加字段、#11 SSR 安全
- 一旦有改动打破上述锁定（如需要引入 simple-icons），立即退回 design 阶段重新评审，不在 tasks 阶段擅自调整
- 子任务之间的依赖严格遵循上方 Mermaid 图；无向边即可并行执行
- 主线（任务 1~11 + 任务 13）全程**无需**新增 npm 依赖，亦**不应**产生任何运行期网络请求

## Workflow Completion

本 spec 的 design 与 tasks 产物已全部生成。

- 可以直接打开 `tasks.md` 逐个点击「Start task」开始执行
- 任务 12（可选 PBT 脚手架）保持未勾选；若希望启用，先同我确认引入 `vitest + fast-check` 到 `devDependencies`，再开始执行
- 本工作流不包含实际实现；实施由后续 task execution 承接

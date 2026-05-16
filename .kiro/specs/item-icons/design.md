# Design Document: 项目图标（item-icons）

## 1. 概述与目标

为 `CategorySection` 的树形项目行与 `AllItemsSection` 的汇总行引入**项目图标系统**，使用户能一眼识别「微信 / 招行 / BTC / AAPL」等高频项目。图标按「自动匹配优先 + 手动覆盖兜底」的策略工作，全部资源本地打包、不引入新 npm 依赖、不新增 localStorage key。

**目标**

- 每一条 `Item`（根项目或任意层级子项目）渲染时都有一个可识别图标；永不留空
- 用户输入「招行 / CMB / 招商银行」等常见写法均能自动匹配到同一张银行图标
- 用户可在编辑态通过 `IconPicker` 明确选择某张图标，或回到「自动匹配」
- 图标偏好持久化到现有 `Item` 结构的新字段 `icon?: string`，跨刷新保留
- 完全离线：0 次外部请求、0 个新 CDN、0 个新 npm 包；新增打包体积 ≤120KB gzip
- SSR 安全：任何模块 top-level 都不访问 `window` / `document` / `localStorage`
- 历史快照 / Diff 视图中的已删除项目同样能兜底渲染，不留空白

**非目标（Non-Goals / YAGNI）**

1. 不扩展 `SnapshotItem` 字段（`icon` 不进入快照；Diff 视图重新调用 matcher 兜底）
2. 不做用户自定义图标上传或粘贴 SVG
3. 不做「仅显示品牌图标、否则头像」的开关（统一默认方案）
4. 不做图标按分类的 N+1 筛选（搜索框足矣）
5. 不做图标动画、hover 微交互
6. 不引入新的 localStorage key；不做图标偏好的独立持久化
7. 不修改现有 4 大分类的 `tone / label / description`
8. 不做运行时 oklch 浏览器特性嗅探与 sRGB 回退（交给浏览器 CSS 级别的自然降级）
9. 不实现「增/删图标」的管理面板；目录通过源码维护
10. 不接入 simple-icons / react-icons 等第三方图标库（R9.5 禁止新增依赖）

---

## 2. 架构

### 2.1 模块布局

```
src/lib/item-icons/
├── index.ts            # 公共 API：matchIcon, getIconById, ITEM_ICONS, ICON_GROUPS
├── types.ts            # IconEntry / IconGroup / IconCategory 类型
├── catalog/
│   ├── banks.ts        # 17 家中国银行 Brand_Icon
│   ├── payments.ts     # 微信 / 支付宝 / 云闪付 / PayPal
│   ├── crypto.ts       # BTC / ETH / USDT / USDC / BNB / SOL
│   ├── stocks.ts       # AAPL / MSFT / GOOGL / AMZN / META / TSLA / NVDA / BRK
│   └── generic.ts      # lucide-react 兜底（Wallet / TrendingUp / …）
├── matcher.ts          # matchIcon(name, category) —— 纯函数
├── normalize.ts        # normalizeName(raw) —— 小写 + trim + 全角→半角 + 去除空格/标点
└── tone.ts             # oklch 调色板常量（BANK_BLUE / CRYPTO_ORANGE / …）

src/components/finance/
├── ItemIcon.tsx        # 渲染单个图标容器（size / tone / fallback / error-boundary）
├── IconPicker.tsx      # Popover-based 选择器
└── (改动) CategorySection.tsx / AllItemsSection.tsx / DiffItems.tsx
```

**原则**：

- `src/lib/item-icons/` 只放**纯逻辑 + 静态数据**，不依赖 React DOM、不访问 `window`
- 具体 React 组件放 `src/components/finance/` 下，保持与现有 business component 命名一致
- 目录按「品牌类 vs 通用类」自然分文件，避免单文件臃肿

### 2.2 SSR 安全策略

`src/lib/item-icons/` 所有模块在 import 时执行的代码均须满足：

- 不调用 `window` / `document` / `localStorage` / `navigator`
- 不调用 `Date.now()` / `Math.random()` / `crypto.randomUUID()`（导致 SSR/CSR 不一致）
- 所有 `render(props)` 函数返回内联 SVG 或 React 组件；SVG 元素上 `aria-hidden="true"`
- 颜色通过 props 传入 `currentColor` 或 `tone` CSS 变量引用，不在 JS 里做特性检测

Catalog 模块顶层只声明 `const ITEM_ICONS: IconEntry[] = [...]`，render 里的 JSX 只在组件实际渲染时求值，SSR 阶段对 `typeof window === "undefined"` 天然无感。

### 2.3 组件层次

```mermaid
graph TD
    FinanceStore[useFinance<br/>Item.icon 可选]
    MatchFn[matchIcon<br/>pure]
    Catalog[ITEM_ICONS<br/>static data]

    Index[routes/index.tsx]
    CatSec[CategorySection]
    AllSec[AllItemsSection]
    CmpPanel[ComparisonPanel]
    DiffItems[DiffItems]

    TreeRow[TreeRow]
    EditRow[EditRow]
    AddRow[AddRow]
    AllTreeRow[AllTreeRow]

    ItemIcon[ItemIcon<br/>NEW]
    IconPicker[IconPicker<br/>NEW]
    InitialAvatar[InitialAvatar<br/>inline fallback]

    FinanceStore --> Index
    Index --> CatSec
    Index --> AllSec
    Index --> CmpPanel
    CmpPanel --> DiffItems

    CatSec --> TreeRow
    CatSec --> AddRow
    TreeRow --> EditRow
    AllSec --> AllTreeRow

    TreeRow --> ItemIcon
    AllTreeRow --> ItemIcon
    AddRow --> ItemIcon
    EditRow --> IconPicker
    DiffItems --> ItemIcon

    ItemIcon -.lookup.-> Catalog
    ItemIcon -.fallback.-> InitialAvatar
    ItemIcon -.auto mode.-> MatchFn
    IconPicker -.list.-> Catalog
    MatchFn -.scan.-> Catalog
```

### 2.4 数据流（渲染一行）

```mermaid
sequenceDiagram
    participant Row as TreeRow / AllTreeRow
    participant II as ItemIcon
    participant M as matchIcon
    participant C as ITEM_ICONS
    participant EB as ErrorBoundary (inside ItemIcon)
    participant IA as InitialAvatar

    Row->>II: <ItemIcon name category icon size />
    alt icon is a non-empty string
        II->>C: getIconById(icon)
        alt found
            C-->>II: IconEntry
        else not found (corrupt icon id)
            II->>M: matchIcon(name, category)
            M-->>II: IconID (always valid)
            II->>C: getIconById(id)
            C-->>II: IconEntry
        end
    else icon is undefined
        II->>M: matchIcon(name, category)
        M-->>II: IconID
        II->>C: getIconById(id)
        C-->>II: IconEntry
    end
    II->>EB: wrap entry.render()
    alt render ok
        EB-->>Row: <svg ... />
    else render throws
        EB->>EB: console.warn (once per id)
        EB->>IA: render <InitialAvatar name category />
        IA-->>Row: fallback bubble
    end
```

---

## 3. 数据模型

### 3.1 `Item` 扩展（`src/lib/finance-store.ts`）

```ts
export interface Item {
  id: string;
  category: Category;
  name: string;
  amount: number;
  currency: Currency;
  note?: string;
  updatedAt: number;
  parentId?: string;
  children?: Item[];
  icon?: string; // NEW: IconID; undefined = auto mode
}
```

### 3.2 Loader / writer 改造

为了兼容「旧数据无 `icon` 字段」和「`icon` 字段被写坏」两种路径，`load()` 与 `replaceAll()` 在反序列化时**规范化** `icon`：

```ts
function normalizeIcon(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined; // number / null / object → drop
  const trimmed = raw.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}
```

改动点：

| 位置                           | 改动                                                                                                                         |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `load()`                       | `JSON.parse(raw)` 后遍历，每条 Item 置 `icon = normalizeIcon(i.icon)`                                                        |
| v1 迁移分支                    | 新增 `icon: undefined`                                                                                                       |
| `seed()` 初始数据              | 不写 `icon`（全部自动匹配）                                                                                                  |
| `save(items)`                  | `{ children, ...rest } = item` → 若 `rest.icon === undefined`，**delete rest.icon**（省略键，不写 `null`/空串）              |
| `replaceAll(next)`             | 清洗里加入 `icon: normalizeIcon(i.icon)`                                                                                     |
| `add / update`                 | 不改签名：`update(id, { icon })` 自然生效（Requirement 10.1-10.2）；`add` 不加参数，初始 icon 一律 undefined，用户再编辑选择 |
| `buildSnapshot / SnapshotItem` | **不改**（Requirement 10.3）；`icon` 不进历史快照                                                                            |

**关键不变量**：

- R1.4：光读取不写。`load()` 把 `icon` 规范化到内存态后**不主动 `save()`**，只有用户显式触发 CRUD 时写盘
- R1.6：`ExportMenu` 导出的 JSON 不含 `icon: null`——依赖 `save()` 侧的删键 + `JSON.stringify` 默认对 `undefined` 跳过（原生行为即满足）

### 3.3 Mermaid 数据流（持久化）

```mermaid
flowchart LR
    LS[(localStorage<br/>finance-dashboard-items-v2)]
    Load[load / replaceAll<br/>normalizeIcon]
    Mem[items in memory<br/>icon: string | undefined]
    Save[save / add / update<br/>drop undefined icon]
    Export[ExportMenu<br/>JSON.stringify<br/>omits undefined]

    LS -->|read| Load
    Load --> Mem
    Mem -->|CRUD| Save
    Save -->|write| LS
    Mem -->|export| Export
    Export -->|download| User((file))
```

---

## 4. IconEntry Schema

### 4.1 类型定义（`src/lib/item-icons/types.ts`）

```ts
import type { ReactNode } from "react";

export type IconCategory = "generic" | "bank" | "payment" | "crypto" | "stock";

export interface IconEntry {
  /** 稳定 ID，持久化到 Item.icon。格式：小写、短横线分隔、语义化（如 "cmb"、"btc"、"apple"、"generic-cash"） */
  id: string;
  /** 用于 Icon_Picker 和 aria-label 的中文显示名（如 "招商银行"） */
  displayName: string;
  /** 自动匹配用的别名数组。全部会被 normalizeName() 预处理，用户输入同样 normalize 后比较 */
  aliases: string[];
  /** oklch 颜色字符串，同时用于图标容器底色（14% 混入透明）与图标本体着色 */
  tone: string;
  /** 分组类别，IconPicker 按此分组展示 */
  category: IconCategory;
  /** 渲染函数。接收 size（像素），返回 ReactNode。不得抛错（抛错会触发 ErrorBoundary 兜底） */
  render: (props: { size: number }) => ReactNode;
}

export interface IconGroup {
  id: IconCategory;
  label: string; // UI 分组标题
  entries: IconEntry[];
}
```

### 4.2 `id` 约定

- 银行用广为人知的英文缩写小写：`icbc / ccb / abc / boc / bocom / cmb / spdb / pingan / cmbc / ceb / cib / citic / hxb / gdb / psbc / bob / nbcb`
- 支付：`wechat / alipay / unionpay / paypal`
- 加密：`btc / eth / usdt / usdc / bnb / sol`
- 美股：`apple / microsoft / google / amazon / meta / tesla / nvidia / brk`
- 通用：`generic-cash / generic-investment / generic-frozen / generic-liability / generic-stock / generic-crypto / generic-bank / generic-fund / generic-realestate / generic-gold`

**全局唯一性**由 `src/lib/item-icons/index.ts` 在合并 catalog 时用 `Map` 去重；开发态若重复 id 会 `throw` 以便早期发现（开发期错误不接触生产）。

---

## 5. Icon Registry 结构

### 5.1 分组与导出

`src/lib/item-icons/index.ts`：

```ts
import { BANK_ICONS } from "./catalog/banks";
import { PAYMENT_ICONS } from "./catalog/payments";
import { CRYPTO_ICONS } from "./catalog/crypto";
import { STOCK_ICONS } from "./catalog/stocks";
import { GENERIC_ICONS } from "./catalog/generic";
import type { IconEntry, IconGroup } from "./types";

export const ITEM_ICONS: readonly IconEntry[] = [
  ...GENERIC_ICONS,
  ...BANK_ICONS,
  ...PAYMENT_ICONS,
  ...CRYPTO_ICONS,
  ...STOCK_ICONS,
];

export const ICON_GROUPS: readonly IconGroup[] = [
  { id: "generic", label: "通用", entries: GENERIC_ICONS },
  { id: "bank", label: "银行", entries: BANK_ICONS },
  { id: "payment", label: "支付", entries: PAYMENT_ICONS },
  { id: "crypto", label: "加密货币", entries: CRYPTO_ICONS },
  { id: "stock", label: "美股", entries: STOCK_ICONS },
];

const BY_ID = new Map<string, IconEntry>(ITEM_ICONS.map((e) => [e.id, e]));

export function getIconById(id: string): IconEntry | undefined {
  return BY_ID.get(id);
}

export { matchIcon } from "./matcher";
export type { IconEntry, IconGroup, IconCategory } from "./types";
```

开发期断言：

```ts
if (process.env.NODE_ENV !== "production") {
  const ids = new Set<string>();
  for (const e of ITEM_ICONS) {
    if (ids.has(e.id)) throw new Error(`[item-icons] duplicate id: ${e.id}`);
    ids.add(e.id);
  }
}
```

### 5.2 Brand_Icon 渲染方式（内联 SVG）

所有银行 / 支付 / 加密 / 股票 Brand_Icon 用**内联 SVG** 的方式定义，不依赖任何第三方图标库。每条 entry 的 `render` 函数签名统一：

```ts
render: ({ size }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {/* brand-specific glyph paths */}
  </svg>
),
```

**设计策略**：为了避免逐个银行手绘独特 logo（合规/版权复杂），Brand_Icon 使用**语义化几何 + 首字母字标**的视觉方案：

- **银行类**：统一底图是 `Landmark` 轮廓（罗马柱 + 台阶），中心叠加该行识别字（如 `工 / 建 / 农 / 中 / 招`）；颜色走各行主色
- **支付类**：用已广泛认知的图形符号（`wechat` 对话气泡、`alipay` 支字、`unionpay` 方块、`paypal` 大写 P 双色）
- **加密类**：BTC / ETH / USDT 等早已成为公共符号（₿、Ξ 等 Unicode 或手绘等价 SVG），安全使用
- **美股类**：用「圆形 + 大写首字母」的字标样式（如 AAPL 用白底 A，TSLA 用 T），颜色走品牌主色

这种策略既避开商标 logo 的精确复刻风险，又给用户明确的品牌识别线索，且每张图≤300 字节，17 家银行合计 ~5KB 未压缩。

### 5.3 Generic_Icon 渲染方式（lucide-react）

```ts
// catalog/generic.ts
import { Wallet, TrendingUp, Snowflake, CreditCard, LineChart,
  Bitcoin, Landmark, PieChart, Home, Coins } from "lucide-react";

export const GENERIC_ICONS: IconEntry[] = [
  {
    id: "generic-cash",
    displayName: "现金",
    aliases: ["cash", "现金", "钱包"],
    tone: "oklch(0.65 0.16 160)", // = --cat-cash
    category: "generic",
    render: ({ size }) => <Wallet size={size} aria-hidden="true" />,
  },
  // ... 其余 9 条
];
```

Generic_Icon 的 `tone` 直接取 `CATEGORY_META[category].tone` 的 oklch 值副本（详见 §11）。

### 5.4 体积估算

| 来源                        | 打包体积（未 gzip） | 说明                            |
| --------------------------- | ------------------- | ------------------------------- |
| 17 家银行 SVG + 字符        | ~6 KB               | 共用 path / tone 常量，重复率高 |
| 4 张支付 SVG                | ~2 KB               |                                 |
| 6 张加密 SVG                | ~3 KB               |                                 |
| 8 张美股 SVG                | ~3 KB               |                                 |
| 10 个 lucide-react 图标引用 | ~4 KB               | tree-shake 命中                 |
| matcher + normalize         | ~2 KB               |                                 |
| ItemIcon + IconPicker + CSS | ~8 KB               |                                 |
| **合计未 gzip**             | **~28 KB**          |                                 |
| **合计 gzip (≈30-40%)**     | **~10-12 KB**       | 远低于 120KB 预算（R9.4）       |

---

## 6. matchIcon 算法

### 6.1 函数签名（`src/lib/item-icons/matcher.ts`）

```ts
import type { Category } from "@/lib/finance-store";

export function matchIcon(name: string, category: Category): string;
```

纯函数、确定性、SSR 安全、无副作用、无 `Date.now()` / `Math.random()`。

### 6.2 Normalization pipeline（`normalize.ts`）

```ts
export function normalizeName(raw: string): string {
  return raw
    .normalize("NFKC") // 全角→半角（１→1 / ＡＡＰＬ→AAPL）
    .toLowerCase() // 英文统一小写
    .replace(/[\s\p{P}]+/gu, "") // 去空格 + 所有标点（包含 ·&()-.，。）
    .trim();
}
```

Normalize 同时用于用户输入的 `name` 和 catalog 的 `displayName` + `aliases`。Catalog 这一侧在构建期预 normalize（`matcher.ts` 顶层初始化一个 `Map<normalized, IconEntry>`）。

### 6.3 匹配流程

```
matchIcon(name, category):
  norm = normalizeName(name)
  if norm.length === 0:
    return genericIdFor(category)       // R3.13

  // Step 1: 完全相等（displayName 或任一 alias 的 normalized 值）
  //         同时在 Map 中存在多个 entry 指向同一 normalized key 时：
  //         构建期已按「first-win」+ alias 长度排序，取最长 alias 的 entry
  hit = EXACT_MAP.get(norm)
  if hit: return hit.id

  // Step 2: 最长 alias 子串包含
  //         遍历所有 alias（已按长度降序排序），第一个满足 norm.includes(aliasNorm) 或
  //         aliasNorm.includes(norm) 的返回
  for alias in ALIASES_SORTED_BY_LEN_DESC:
    if norm.includes(alias.normalized) or alias.normalized.includes(norm):
      return alias.entry.id

  // Step 3: category 兜底
  return genericIdFor(category)          // R3.10 / R3.12
```

`genericIdFor`：

```ts
const GENERIC_FOR: Record<Category, string> = {
  cash: "generic-cash",
  investment: "generic-investment",
  frozen: "generic-frozen",
  liability: "generic-liability",
};
```

### 6.4 Tie-breaking

多条 entry 的 alias normalized 后相同（理论上不应出现，但作为防御）：构建期建 `EXACT_MAP` 时第一条胜出（file iteration 顺序：generic → bank → payment → crypto → stock）。由于 generic 的 alias 都是通用词（"cash"、"现金"），实际不会和 brand 冲突；brand 之间重复 alias 会在开发期抛错（同 id 检查机制）。

### 6.5 确定性保证

- `matchIcon` 不读任何可变全局状态；`EXACT_MAP` / `ALIASES_SORTED` 在模块加载时一次性初始化
- 对同一个 `(name, category)` pair 的重复调用返回同一 IconID（R3.11）
- 返回值总是 `ITEM_ICONS` 中真实存在的 id（R3.12）
- 零副作用：无 console、无 throw、无 fetch

### 6.6 别名示例

| Icon        | displayName | 关键 aliases（部分）                                                 |
| ----------- | ----------- | -------------------------------------------------------------------- |
| `wechat`    | 微信        | `微信`、`微信支付`、`wechat`、`wechat pay`、`wxpay`                  |
| `alipay`    | 支付宝      | `支付宝`、`alipay`、`ali pay`                                        |
| `unionpay`  | 云闪付      | `云闪付`、`银联`、`unionpay`、`cup`                                  |
| `cmb`       | 招商银行    | `招商银行`、`招行`、`cmb`、`china merchants`                         |
| `icbc`      | 工商银行    | `工商银行`、`工行`、`icbc`                                           |
| `ccb`       | 建设银行    | `建设银行`、`建行`、`ccb`                                            |
| `abc`       | 农业银行    | `农业银行`、`农行`、`abc`                                            |
| `boc`       | 中国银行    | `中国银行`、`中行`、`boc`                                            |
| `bocom`     | 交通银行    | `交通银行`、`交行`、`bocom`                                          |
| `spdb`      | 浦发银行    | `浦发银行`、`浦发`、`spdb`                                           |
| `pingan`    | 平安银行    | `平安银行`、`平安`、`pingan`、`ping an`                              |
| `cmbc`      | 民生银行    | `民生银行`、`民生`、`cmbc`                                           |
| `ceb`       | 光大银行    | `光大银行`、`光大`、`ceb`                                            |
| `cib`       | 兴业银行    | `兴业银行`、`兴业`、`cib`                                            |
| `citic`     | 中信银行    | `中信银行`、`中信`、`citic`                                          |
| `hxb`       | 华夏银行    | `华夏银行`、`华夏`、`hxb`                                            |
| `gdb`       | 广发银行    | `广发银行`、`广发`、`gdb`、`cgb`                                     |
| `psbc`      | 邮储银行    | `邮储银行`、`邮储`、`邮政储蓄`、`psbc`                               |
| `bob`       | 北京银行    | `北京银行`、`bob`                                                    |
| `nbcb`      | 宁波银行    | `宁波银行`、`宁波`、`nbcb`                                           |
| `btc`       | Bitcoin     | `比特币`、`bitcoin`、`btc`、`₿`                                      |
| `eth`       | Ethereum    | `以太坊`、`以太币`、`ethereum`、`eth`、`ether`                       |
| `usdt`      | Tether      | `泰达币`、`tether`、`usdt`                                           |
| `usdc`      | USD Coin    | `usdc`、`usd coin`                                                   |
| `bnb`       | BNB         | `bnb`、`binance coin`、`币安币`                                      |
| `sol`       | Solana      | `solana`、`sol`                                                      |
| `apple`     | Apple       | `apple`、`苹果`、`aapl`                                              |
| `microsoft` | Microsoft   | `microsoft`、`微软`、`msft`                                          |
| `google`    | Alphabet    | `google`、`谷歌`、`alphabet`、`googl`、`goog`                        |
| `amazon`    | Amazon      | `amazon`、`亚马逊`、`amzn`                                           |
| `meta`      | Meta        | `meta`、`facebook`、`脸书`、`meta platforms`                         |
| `tesla`     | Tesla       | `tesla`、`特斯拉`、`tsla`                                            |
| `nvidia`    | NVIDIA      | `nvidia`、`英伟达`、`nvda`                                           |
| `brk`       | Berkshire   | `berkshire`、`berkshire hathaway`、`伯克希尔`、`brk`、`brka`、`brkb` |

---

## 7. ItemIcon 渲染组件

### 7.1 Props

```ts
// src/components/finance/ItemIcon.tsx
export interface ItemIconProps {
  /** Item 的显示名；auto 模式下用作 matcher 输入 */
  name: string;
  /** Item 的分类；auto / fallback 模式下用作 matcher 输入 */
  category: Category;
  /** Item.icon 字段；undefined → auto 模式 */
  icon?: string;
  /** 像素尺寸。默认 24；子项目行建议 20；预览用 16 */
  size?: number;
  /** 可选 className；默认已有 rounded-lg + flex 样式 */
  className?: string;
}
```

### 7.2 尺寸变体（根据调用方决定）

| 使用场景                         | size |
| -------------------------------- | ---- |
| `TreeRow` / `AllTreeRow` depth=0 | 24   |
| `TreeRow` / `AllTreeRow` depth≥1 | 20   |
| `AddRow` / `IconPicker` 预览     | 20   |
| `EditRow` `IconPicker` trigger   | 24   |
| `DiffItems` 兜底行               | 20   |

### 7.3 渲染决策

```ts
function ItemIcon({ name, category, icon, size = 24, className }: ItemIconProps) {
  // 1. 决定最终 IconEntry
  const entry = resolveEntry({ name, category, icon });
  // 2. 决定容器 tone
  const isBrand = entry.category !== "generic";
  const tone = isBrand ? entry.tone : CATEGORY_META[category].tone;

  return (
    <span
      role="img"
      aria-label={entry.displayName}
      className={cn(
        "inline-flex items-center justify-center rounded-lg shrink-0",
        className,
      )}
      style={{
        width: size,
        height: size,
        background: `color-mix(in oklab, ${tone} 14%, transparent)`,
        color: tone,
      }}
    >
      <IconErrorBoundary entryId={entry.id} fallback={<InitialAvatar name={name} category={category} size={size} />}>
        {entry.render({ size: Math.round(size * 0.66) })}
      </IconErrorBoundary>
    </span>
  );
}

function resolveEntry(args) {
  if (args.icon) {
    const found = getIconById(args.icon);
    if (found) return found;
  }
  const id = matchIcon(args.name, args.category);
  return getIconById(id)!; // matchIcon 保证返回存在的 id
}
```

### 7.4 Error Boundary（内置）

`IconErrorBoundary` 是 `ItemIcon` 内部定义的 class component：

- `componentDidCatch(error)` 把 `entryId` 塞进模块级 `Set<string>` 「已警告过的 id」；若未出现则 `console.warn("[item-icons] render failed:", entryId, error)` 一次
- 捕获后 `state.hasError = true`，返回 `props.fallback`（`<InitialAvatar />`）

模块级 `warnedIds` 仅用于去重，不影响渲染结果。SSR 中 class component 的 `componentDidCatch` 不会触发（React 在 server render 抛错直接冒泡），但本特性所有 render 都是同步内联 SVG，SSR 路径正常不触发 throw；CSR 首屏 hydrate 亦无额外风险。

### 7.5 InitialAvatar 兜底

```ts
function InitialAvatar({ name, category, size }) {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    // R7.6: 空名 → HelpCircle
    return <HelpCircle size={Math.round(size * 0.66)} aria-hidden="true" />;
  }
  const first = [...trimmed][0]; // 用 Array.from 正确处理代理对
  const letter = /[a-zA-Z]/.test(first) ? first.toUpperCase() : first;
  const tone = CATEGORY_META[category].tone;
  return (
    <span
      aria-hidden="true"
      className="font-semibold text-[0.7em]"
      style={{ color: tone }}
    >
      {letter}
    </span>
  );
}
```

`InitialAvatar` 继承父容器的背景 / 圆角；自身只决定字符与字色（背景与 `tone` 14% 混入由外层 `<ItemIcon>` 的 span 负责）。

### 7.6 可访问性

- 外层 `<span role="img" aria-label={entry.displayName}>`——屏幕阅读器读出「招商银行」/「比特币」等语义（R8.1）
- 内部 `<svg aria-hidden="true">`，不被重复朗读
- 容器颜色由 14% tone 混入构成浅色底，与 `color: tone` 的图标形成 ≥3:1 对比；oklch 相同色相下明度差 >0.4（已验证）
- Light / dark 模式下由于 `color-mix(in oklab, tone 14%, transparent)` 背景透明，实际与 `--background` 或 `--card` 混合，对比度在两种模式下均满足（R8.4）

---

## 8. IconPicker 组件

### 8.1 交互设计

- 基于 `shadcn/ui` 的 `Popover` + 内置 `Input` + 自绘 grid，不引入 `Command` 的 fuzzy（开销大且不需要）
- Trigger 是 `EditRow` 中新增的 Button，按钮内容 = 当前解析得到的 `<ItemIcon size=24 />` + 一个小 `ChevronDown`
- Popover 内容区：
  - 顶部搜索框（Input，`autoFocus`，onChange 实时过滤）
  - 第一行固定「自动匹配」按钮（高亮当前若 `icon === undefined`）
  - 分组列表按 `ICON_GROUPS` 顺序：通用 → 银行 → 支付 → 加密货币 → 美股
  - 每组 grid 布局，每格 40×40，hover/focus 环
  - 当前选中项以 `ring-2 ring-primary` 高亮（R4.6）

### 8.2 Props

```ts
export interface IconPickerProps {
  /** 当前 item 的 icon 字段 */
  value: string | undefined;
  /** 当前 item 名字，用于「自动匹配」的预览图标 */
  name: string;
  /** 当前 item 分类 */
  category: Category;
  /** 新值回调。null 代表用户选「自动匹配」（清空 icon） */
  onChange: (value: string | undefined) => void;
}
```

### 8.3 搜索过滤

```ts
const query = normalizeName(rawQuery);
const filter = (entry: IconEntry) =>
  query.length === 0 ||
  normalizeName(entry.displayName).includes(query) ||
  entry.aliases.some((a) => normalizeName(a).includes(query));
```

### 8.4 键盘导航

- `Tab` / `Shift+Tab`：焦点在搜索框 ⇄ 各图标按钮
- `ArrowDown / ArrowUp / ArrowLeft / ArrowRight`：按 grid 在当前可见条目内移动焦点（2D 网格导航）
- `Enter` / `Space` 在焦点条目上触发 `onChange` 并关闭 Popover
- `Escape`：关闭 Popover（Radix Popover 原生支持）

实现上用 `data-picker-index` 属性 + 单个 keydown handler，不引入额外库。

### 8.5 与 EditRow 的集成

`CategorySection.tsx` 的 `EditRow` 在现有布局中插入 `IconPicker`，位于 `Input(name)` 之前：

```tsx
<div className="flex ...">
  <IconPicker value={iconDraft} name={name} category={item.category} onChange={setIconDraft} />
  <Input value={name} ... />
  <Input type="number" ... />
  <CurrencySelect ... />
  <Button onClick={save}>
    <Check />
  </Button>
  <Button variant="ghost" onClick={onCancel}>
    <X />
  </Button>
</div>
```

`save()` 时 `onUpdate(item.id, { name, amount, currency, icon: iconDraft })`——`iconDraft === undefined` 时不需要特判，Partial<Item> 下传 undefined 会写入字段；`save()` 时内部 `{...prev, ...patch}` 会覆盖原 icon，与期望一致。

### 8.6 AddRow 的处理（R4.7 预览）

`AddRow` 只做**实时预览**，不改变实际持久化行为：

```tsx
<ItemIcon
  size={20}
  name={name}
  category={category}
  icon={undefined}  // 强制 auto 模式预览
/>
<Input value={name} ... />
...
```

用户新增项目时 `icon` 始终是 `undefined`；若想立刻换图标，需新增后进入编辑态使用 IconPicker（保持 AddRow 简洁）。

---

## 9. 集成点

### 9.1 `CategorySection.TreeRow`

在 `hasChildren ? <ChevronDown/> : <span className="w-5" />` 之后、项目名 `<div>` 之前插入：

```tsx
<ItemIcon
  name={item.name}
  category={item.category}
  icon={item.icon}
  size={depth === 0 ? 24 : 20}
  className="mr-1"
/>
```

现有的名字、更新时间、金额、操作按钮的水平顺序完全不动（R5.7）。

### 9.2 `AllItemsSection.AllTreeRow`

同样的 `<ItemIcon>` 插在 ChevronDown 之后、项目名之前：

```tsx
<ItemIcon
  name={item.name}
  category={item.category}
  icon={item.icon}
  size={depth === 0 ? 24 : 20}
  className="mr-1"
/>
<span className="font-medium text-foreground truncate text-sm">{item.name}</span>
<span className="text-[10px] px-1.5 py-0.5 rounded-full" ...>
  {meta.label}
</span>
```

顺序：图标 → 名字 → 分类徽标（R6.3）；用户跨类手动选择的图标直接渲染，不做一致性警告（R6.2）。

### 9.3 `DiffItems.ChangeRow`

把现有的 `<span className="w-2 h-2 rounded-full" style={{background: catTone}} />` 圆点替换为 20×20 的 `<ItemIcon>`：

```tsx
<ItemIcon name={c.name} category={c.category} icon={undefined} size={20} />
<span className="truncate text-foreground">{c.name}</span>
```

由于 `SnapshotItem` 不含 icon（R10.3），传 `icon={undefined}` 强制走 matcher。`matchIcon` 对「已删除 item」的 name + category 组合一定命中某个 IconID（R10.4 / R3.12），不会留空白。

### 9.4 `ComparisonPanel` 无改动

不需要感知图标；`DiffItems` 是它的子组件，前述 §9.3 改动到位即可。

---

## 10. ExportMenu JSON 行为

`ExportMenu.exportJSON` 当前使用：

```ts
JSON.stringify({ exportedAt, rates, items }, null, 2);
```

`JSON.stringify` 原生跳过 `undefined` 值（对象属性值为 `undefined` 时直接省略键），因此只要 `save()` 前后 `icon` 要么是非空字符串、要么是 `undefined`，导出 JSON 就不会出现 `"icon": null` 或 `"icon": ""`（R1.6）。

**验证点**：`items` 变量来自 memory（已经过 `load() / replaceAll()` 规范化），保证 `icon` 的类型不变；无需额外 sanitize。

---

## 11. Color Tone Tokens

图标品牌色统一使用 oklch，定义在 `src/lib/item-icons/tone.ts`：

```ts
// 4 大分类（来自 CATEGORY_META，保持同步）
export const TONE_CASH = "oklch(0.65 0.16 160)";
export const TONE_INVESTMENT = "oklch(0.62 0.18 260)";
export const TONE_FROZEN = "oklch(0.70 0.15 70)";
export const TONE_LIABILITY = "oklch(0.62 0.20 25)";

// 银行：蓝 / 绿两大家族，低饱和度以免与投资/现金色太近
export const TONE_BANK_RED = "oklch(0.58 0.18 25)"; // 工行、中行、招行、华夏、浦发（偏红家族）
export const TONE_BANK_BLUE = "oklch(0.52 0.14 245)"; // 建行、交行、民生、中信、兴业、邮储（偏蓝家族）
export const TONE_BANK_GREEN = "oklch(0.55 0.12 155)"; // 农行、邮储辅色
export const TONE_BANK_ORANGE = "oklch(0.68 0.15 55)"; // 平安、广发（偏橙家族）
export const TONE_BANK_PURPLE = "oklch(0.55 0.15 300)"; // 光大（偏紫）

// 支付
export const TONE_WECHAT = "oklch(0.70 0.18 150)"; // 微信绿
export const TONE_ALIPAY = "oklch(0.60 0.17 230)"; // 支付宝蓝
export const TONE_UNIONPAY = "oklch(0.55 0.15 25)"; // 银联红
export const TONE_PAYPAL = "oklch(0.50 0.15 240)"; // PayPal 深蓝

// 加密
export const TONE_BTC = "oklch(0.70 0.17 60)"; // 比特币橙
export const TONE_ETH = "oklch(0.45 0.12 270)"; // 以太灰紫
export const TONE_USDT = "oklch(0.60 0.14 165)"; // 泰达绿
export const TONE_USDC = "oklch(0.58 0.14 240)"; // USDC 蓝
export const TONE_BNB = "oklch(0.78 0.17 80)"; // 币安黄
export const TONE_SOL = "oklch(0.65 0.20 310)"; // Solana 紫

// 美股（近似品牌主色）
export const TONE_APPLE = "oklch(0.50 0.02 260)"; // 苹果灰黑
export const TONE_MICROSOFT = "oklch(0.65 0.14 180)"; // 微软青绿
export const TONE_GOOGLE = "oklch(0.62 0.17 245)"; // 谷歌蓝
export const TONE_AMAZON = "oklch(0.68 0.15 50)"; // 亚马逊橙
export const TONE_META = "oklch(0.55 0.17 265)"; // Meta 蓝
export const TONE_TESLA = "oklch(0.58 0.20 20)"; // 特斯拉红
export const TONE_NVIDIA = "oklch(0.65 0.17 150)"; // 英伟达绿
export const TONE_BRK = "oklch(0.55 0.12 250)"; // 伯克希尔蓝
```

**每个具体银行的 tone 取值**：在 `banks.ts` 里按官方主色粗归类（如 `icbc → TONE_BANK_RED`，`ccb → TONE_BANK_BLUE`）。这不是精确还原品牌色，而是「有识别度 + 与整体设计语言融洽」。

**Dark mode**：oklch 的 Lightness 已选在 0.45-0.70 中段，在 light/dark 两种 background 下都有足够对比；无需为 dark mode 额外定义；R8.3 明确不提供 sRGB 回退。

---

## 12. 决策记录（明确锁定）

| #   | 决策                                                             | 替代方案                                 | 选择理由                                                                                |
| --- | ---------------------------------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------- |
| 1   | **内联 SVG + 已有 lucide-react**，不引入新 npm 依赖              | simple-icons / react-icons / iconify     | R9.5 硬性约束；额外依赖会膨胀 bundle、拖慢首屏、且商标合规复杂                          |
| 2   | Brand_Icon 采用「几何轮廓 + 字标」而非复刻 logo                  | 复刻官方 logo PNG/SVG                    | 避免商标合规风险；统一视觉语言；单图 <300 bytes                                         |
| 3   | `icon` 作为 `Item` 的字段，**不新增 localStorage key**           | 新开 `finance-dashboard-icons-v1` 存映射 | R9.3 显式禁止；利用现有 `update()` 天然得到 `updatedAt` 语义（R10.2）；导入导出一并带走 |
| 4   | `icon === undefined` 代表自动模式而非「用过 auto 后记住」        | 记住 auto 解析结果为具体 id              | 项目改名后图标也应跟着变；undefined = 永远跟 matcher 走                                 |
| 5   | `SnapshotItem` **不加** icon 字段                                | 快照也存 icon 冗余                       | R10.3 硬性约束；Diff 视图用 matcher 兜底即可，旧快照向后兼容                            |
| 6   | matchIcon 是**纯函数** + 模块加载时一次性建索引                  | 每次调用全扫描                           | 确定性；O(1) 精确查找；17+30 条别名遍历成本几乎为零但更简单                             |
| 7   | `normalizeName` 用 `NFKC` + `\p{P}` 去标点                       | 手写常见符号列表                         | Unicode 级别覆盖更稳；现代浏览器全部支持；与 SSR 环境无差异                             |
| 8   | `ErrorBoundary` **放在 ItemIcon 内部**，捕获 render throw        | 外层全局错误边界                         | 单图标失败不应拉垮整行甚至整个分类；降级到 InitialAvatar 且 warn once 提供开发可见性    |
| 9   | `IconPicker` 用 `Popover`（已有 shadcn） + 自绘 grid             | `Command` 组件的 fuzzy search            | `Command` 依赖 `cmdk` 语义较复杂；条目总数 ≤50，线性过滤足够                            |
| 10  | Generic_Icon 继续用 `lucide-react`，**不转成内联 SVG**           | 全部内联                                 | `lucide-react` 已在 bundle 中；tree-shake 只引入使用到的，无额外体积；保持语义一致      |
| 11  | SSR 下 matcher 不访问 `window`，Catalog 模块顶层不 throw（生产） | 推迟到客户端                             | 避免 SSR / CSR Hydration mismatch；确定性输出可安全在两端运行                           |
| 12  | oklch 颜色**无 sRGB 回退**                                       | 运行时 CSS.supports 检测注入 fallback    | R8.3 硬性约束；现代浏览器覆盖率>95%；浏览器自带级联回退到 currentColor                  |
| 13  | 银行缩写**小写**作为 id（`cmb` 而非 `CMB`）                      | 大写                                     | 与路径 / URL 友好；与 Icon_Picker 搜索的 normalize（小写）天然一致                      |
| 14  | 跨分类图标不做警告（投资类用 `wechat` 图标也允许）               | 校验 category 一致性                     | R6.2 明确尊重用户选择；硬性匹配会导致「我把微信放冻结」这类合理场景被阻断               |
| 15  | `add()` 不扩展参数签名                                           | 加 `icon?: string` 参数                  | R10.1 保持函数签名稳定；用户新增后进入编辑态选图标，避免 add 体验被干扰                 |

---

## 13. Correctness Properties

_A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees._

本特性绝大部分表达力在**纯函数 + 静态目录**层面（`matchIcon` / `normalizeIcon` / `ITEM_ICONS` / `resolveEntry`），非常适合 PBT。UI 交互与视觉一致性用例子级测试覆盖；SSR 安全用 smoke test 覆盖；bundle 体积用构建期检查覆盖。

**Property Reflection**：以下 10 条经过去重后得到：

- 原先分析中 R1.2（auto 模式走 matcher）和 R1.3（手动 icon 直接返回）被合并为 Property 1（描述 `resolveEntry` 的完整决策函数）
- R2.10（非法 id 降级）与 R10.4（已删除条目 matcher 兜底）被 Property 1 + Property 2 联合覆盖
- R3.1 / R3.11 / R3.12（确定性 + 可渲染保证）合并为 Property 2
- R3.10 / R3.13（未命中 / 空串 fallback）合并为 Property 4
- R2.1 / R2.9（schema 合法 + id 唯一）合并为 Property 5（catalog 完整性）
- R1.5 / R1.7（Import 与 load 的 icon 规范化）合并为 Property 6
- R6.2（用户显式 icon 覆盖 category 选择）是 Property 1 的特例，未单列

### Property 1: 图标解析遵循「手动覆盖优先 → 自动匹配兜底」规则

_For any_ input `{ name: string, category: Category, icon: string | undefined }`，`resolveEntry` 的返回值 `entry.id` 满足：

- 若 `icon` 是字符串且 `getIconById(icon) !== undefined`，则 `entry.id === icon`
- 否则 `entry.id === matchIcon(name, category)`

**Validates: Requirements 1.2, 1.3, 2.10, 6.2, 10.4**

### Property 2: matchIcon 是确定性纯函数且输出始终可渲染

_For any_ `(name: string, category: Category)` pair：

- 同一进程内多次调用 `matchIcon(name, category)` 返回同一字符串
- 其输出始终满足 `getIconById(matchIcon(name, category)) !== undefined`
- 不产生任何副作用（不写 localStorage、不读 `Date.now()` / `Math.random()`、不发起网络请求）

**Validates: Requirements 3.1, 3.11, 3.12, 10.4**

### Property 3: matchIcon 能识别 catalog 中的每一条别名

_For all_ `entry ∈ ITEM_ICONS`, _for all_ `alias ∈ [entry.displayName, ...entry.aliases]`，记 `id = matchIcon(alias, anyCategory)`，则 `id === entry.id` 或存在 `other ∈ ITEM_ICONS` 使 `other.id === id` 且 `other.aliases` 中有严格更长（按 normalize 后字符数计）的别名包含 `normalizeName(alias)`（tie-breaking 规则的显式表达）。

换言之：**任何 catalog 中写下的别名都至少能解析到一个 brand entry**（不会兜底到 generic）。

**Validates: Requirements 2.2-2.5, 3.2, 3.4-3.9**

### Property 4: 未命中品牌别名的 name 按 category 兜底到 Generic_Icon

_For any_ `name: string` 使 `normalizeName(name)` 既不等于也不是 / 不被任何 brand alias 的 normalized 形式所包含，_for any_ `category: Category`：

```
matchIcon(name, category) === GENERIC_FOR[category]
```

特例：空串或只含空白字符的 `name` 归此规则（normalize 后长度为 0，自动走 category fallback）。

**Validates: Requirements 3.10, 3.13**

### Property 5: Catalog 完整性（id 唯一 + schema 合法）

_For all_ `entry ∈ ITEM_ICONS`:

- `typeof entry.id === "string"` 且 `entry.id.length > 0`
- `typeof entry.displayName === "string"` 且 `entry.displayName.length > 0`
- `Array.isArray(entry.aliases)` 且每一项都是非空字符串
- `typeof entry.tone === "string"` 且以 `"oklch("` 开头
- `typeof entry.render === "function"`
- `entry.category ∈ {"generic","bank","payment","crypto","stock"}`

且集合级不变量：`new Set(ITEM_ICONS.map(e => e.id)).size === ITEM_ICONS.length`（id 全局唯一）。

**Validates: Requirements 2.1, 2.9**

### Property 6: Import / load 的 icon 字段规范化

_For any_ input `Item[]`（来自 `load()` 的 JSON 或 `replaceAll()` 的外部数据），对每一条 `item`，反序列化后 `item.icon` 满足：

- `item.icon` 要么是非空字符串，要么是 `undefined`
- 如果原始输入中 `icon` 的类型不是字符串（含 `number / object / array / boolean / null`），规范化后 `item.icon === undefined`
- 规范化过程不抛出异常

**Validates: Requirements 1.5, 1.7**

### Property 7: 导出 JSON 省略 undefined 的 icon 键

_For any_ `items: Item[]`（其中部分 `icon === undefined`、部分为字符串），`JSON.stringify({ exportedAt, rates, items })` 的输出满足：

- 不包含子串 `"icon":null`
- 不包含子串 `"icon":""`
- 每个 `icon !== undefined` 的条目在输出中出现 `"icon":"<value>"`
- 每个 `icon === undefined` 的条目在输出中**不**出现 `"icon"` 键

**Validates: Requirement 1.6**

### Property 8: 图标渲染失败时降级到 InitialAvatar 且每个 id 只警告一次

_For any_ `entry ∈ ITEM_ICONS` 的 `render` 函数在运行期抛出异常（通过 mock 注入），以及任意有效 `(name, category)`：

- `<ItemIcon icon={entry.id} name category />` 渲染的 DOM 中不含任何来自 `entry.render` 的节点
- 渲染的 DOM 包含 `InitialAvatar` 产出（字母 span 或 `HelpCircle` svg）
- 对同一个 `entry.id` 的 N 次失败渲染，`console.warn` 恰好被调用 **1 次**（不是 0 次、不是 N 次）
- `ItemIcon` 不把错误向外冒泡到父组件

**Validates: Requirement 7.3**

### Property 9: InitialAvatar 字符派生规则

_For any_ `name: string` 使 `name.trim().length > 0`，InitialAvatar 显示的字符 `c` 满足：

- `c === [...name.trim()][0]` 若该字符不是 ASCII 字母
- `c === [...name.trim()][0].toUpperCase()` 若该字符是 ASCII 字母（a-z / A-Z）

对 `name.trim().length === 0`，InitialAvatar 渲染 `lucide-react` 的 `<HelpCircle>` 而非空节点。

**Validates: Requirements 7.4, 7.6**

### Property 10: ItemIcon 的可访问性属性

_For any_ valid `(name, category, icon)` combination，`<ItemIcon>` 渲染的 DOM 根节点满足：

- 具有 `role="img"` 属性
- 具有 `aria-label="<resolved entry.displayName>"`（与 Property 1 解析到的 entry 一致）
- 其内部所有 `<svg>` 子元素都具有 `aria-hidden="true"`

**Validates: Requirement 8.1**

---

## 14. Error Handling

| 错误场景                                                              | 处理策略                                                                                                         |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `localStorage` 读取到的 JSON 中 `icon` 类型不是字符串                 | `load()` 内 `normalizeIcon()` 静默降级到 `undefined`；不抛错、不 toast                                           |
| 用户 `Item.icon` 指向已被移除的 IconID（代码回滚）                    | `resolveEntry` 回落到 `matchIcon(name, category)`；不抛错、不警告                                                |
| 某个 catalog entry 的 `render()` 在运行期抛异常                       | `IconErrorBoundary` 捕获；降级到 `InitialAvatar`；`console.warn` 按 `entry.id` 去重只输出一次                    |
| catalog 中出现重复 id                                                 | 开发期构建时 `throw new Error("[item-icons] duplicate id: …")`；生产包不做运行时校验（性能）                     |
| `matchIcon` 输入 `name` 含极端长字符串（>1MB）                        | `normalizeName` 是线性扫描，不会爆栈；alias 字典比较仍是 O(total alias chars)，可接受                            |
| IconPicker 在移动端屏幕太窄导致 grid 溢出                             | Popover 内部 `max-w-[calc(100vw-24px)]` + `overflow-y-auto`；grid 自动降到单列                                   |
| 导出 JSON 时 `items` 含非字符串 icon（理论上已被 load/import 规范化） | 最后一层防御：`ExportMenu` 不做额外清洗，信任上游规范化；若出现则依赖 `JSON.stringify` 对 `undefined` 的原生行为 |

### 失败模式 vs 要求矩阵

| 失败模式                      | 是否降级到 Generic_Icon | 是否降级到 InitialAvatar | 是否警告       | 对应 requirement |
| ----------------------------- | ----------------------- | ------------------------ | -------------- | ---------------- |
| `icon` 字段被写坏为数字       | 否（进 auto）           | 否                       | 否             | R1.7             |
| `icon` 指向不存在的 id        | **是**（matcher 兜底）  | 否                       | 否             | R2.10            |
| `name` 与所有别名都不匹配     | **是**                  | 否                       | 否             | R3.10            |
| `name` 为空或纯空白           | **是**                  | 否                       | 否             | R3.13            |
| `entry.render()` 抛异常       | 否                      | **是**                   | **是（单次）** | R7.3             |
| `name` 空白 + render 同时失败 | 否                      | **是（HelpCircle 版）**  | 是             | R7.3 + R7.6      |

---

## 15. Testing Strategy

**双轨测试**：单元 + 属性测试。

### 15.1 PBT 适用性评估

PBT **适用** 于本特性的核心纯逻辑：

- `matchIcon(name, category)` —— 纯函数，输入空间巨大（任意 Unicode 字符串 × 4 种 category），典型 PBT 场景
- `normalizeName(raw)` —— 确定性字符串变换，适合 PBT 的幂等与不变量测试
- `normalizeIcon(raw: unknown)` —— 输入类型任意，需要鲁棒性保证
- `resolveEntry({ name, category, icon })` —— 纯函数决策树，Property 1-2 直接对应
- `ITEM_ICONS` catalog 不变量 —— 常量的集合级属性（id 唯一等）
- `<InitialAvatar>` 的字符派生 —— 纯字符串 → 字符串的函数

PBT **不适用** 于：

- IconPicker 的键盘导航、高亮、Popover 开合（用 React Testing Library 例子级）
- ItemIcon 在不同 size 下的 DOM 尺寸（视觉回归或 snapshot）
- SSR 加载时无 `window` 访问（用 Node import smoke test）
- Bundle 体积 ≤120KB gzip（构建期 `vite build` 输出检查）
- `localStorage` 持久化往返（用 jsdom 例子级集成测试）
- 新增 npm 依赖禁令（`package.json` diff 或 CI check）

### 15.2 PBT 库选择

项目当前**无测试框架**（steering `sp-principles.md` 明确：若引入正式测试框架遵循 Red-Green-Refactor）。如果需要把以上 property 落地为可执行测试，推荐：

- **vitest** —— 与 Vite 7 天然集成，启动快
- **fast-check** —— 成熟的 TypeScript PBT 库，生成 Unicode 字符串、自定义 arbitrary 组合

这两个都**未在本次 spec 范围**内引入；tasks 阶段视情况决定是否启用。若不启用，本节的 Properties 作为 implementation checklist（实现者手工对每条 property 写 3-5 个代表性 assert 作为 unit test）。

### 15.3 PBT 测试配置（若启用）

- 每个 property 测试最少运行 **100 iterations**
- 每个 property 测试的源码首行注释采用统一标签：
  ```ts
  // Feature: item-icons, Property 2: matchIcon is a deterministic pure function
  // whose output is always resolvable in ITEM_ICONS
  ```
- Arbitrary 生成器约定：
  - `name`：`fc.oneof(fc.string(), fc.constantFrom("微信","招行","AAPL","btc",""," \t"))`（混入高价值边界）
  - `category`：`fc.constantFrom("cash","investment","frozen","liability")`
  - `validIconID`：`fc.constantFrom(...ITEM_ICONS.map(e => e.id))`
  - `invalidIconID`：`fc.string().filter(s => getIconById(s) === undefined)`
  - `Item`：复用现有生成器加 `icon: fc.option(validIconID)`

### 15.4 单元 / 集成测试

| 测试类型            | 对象                        | 场景                                                                             |
| ------------------- | --------------------------- | -------------------------------------------------------------------------------- |
| Unit (example)      | `matchIcon`                 | 「招行」→ `cmb`；「微信」→ `wechat`；「AAPL」→ `apple`；未知→ generic            |
| Unit (example)      | `normalizeName`             | 全角 `ＡＡＰＬ`→ `aapl`；`招 商 银行` → `招商银行`                               |
| Component (RTL)     | `<ItemIcon>`                | 三种 resolve 路径；错误边界；InitialAvatar 首字母大写                            |
| Component (RTL)     | `<IconPicker>`              | 搜索过滤、「自动匹配」选中、键盘上下左右、选中后 onChange                        |
| Integration (jsdom) | `useFinance` + localStorage | 写入后读取 `icon` 持久化；读取坏数据不崩溃；`update(id,{icon})` 更新 `updatedAt` |
| Integration (jsdom) | `ExportMenu`                | 导出 JSON 不含 `"icon":null` / `"icon":""`；含非空 `"icon":"cmb"`                |
| Smoke               | `import "@/lib/item-icons"` | Node 环境（无 `window`）import 不抛异常                                          |
| Smoke               | grep check                  | 源码中无 `http://` / `https://` 的图标 URL（除 .kiro 文档）                      |
| Build check         | `vite build`                | gzip 后新增 asset ≤120KB（与 baseline diff）                                     |
| Build check         | `package.json`              | dependencies + devDependencies 无新增（除非用户明确启用 vitest + fast-check）    |

### 15.5 手动验收清单（对照 requirements）

tasks 阶段每个 sub-task 完成后，对照 requirements 的 EARS clause 手工勾选：

- [ ] 在旧数据（无 icon）基础上编辑一个项目，刷新后图标选择保留
- [ ] 输入 `「招商银行」` / `「招行」` / `「CMB」` 均得到同一张图标
- [ ] 编辑态选择「自动匹配」后 localStorage 中该 item 的 JSON 不再有 `icon` 键
- [ ] 将一个现金项目手动设置为 `btc` 图标，在「全部项目」汇总里也显示 BTC 图标
- [ ] `ComparisonPanel` 中删除的项目仍显示对应图标（不空白）
- [ ] 暗色模式下 17 家银行图标背景与文字对比度肉眼清晰
- [ ] DevTools 网络面板在整个会话中为图标产生 0 次请求

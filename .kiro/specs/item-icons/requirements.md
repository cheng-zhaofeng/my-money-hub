# Requirements Document

## Introduction

当前资金看板的每一行项目（`CategorySection` 树行 + `AllItemsSection` 汇总行）只有文字标题，视觉上缺乏识别度，用户看一眼「微信」「招商银行」「Bitcoin」「AAPL」这些项目时没有图标辅助认知。

本特性为每个 `Item`（父项目和任意层级的子项目）引入可选的**项目图标（Item Icon）**系统：

- 内置一套**本地打包**的品牌图标库，覆盖中国主流银行、第三方支付、头部加密货币、常见美股等高频场景，配合 `lucide-react` 泛化图标作为兜底。
- 提供**自动匹配（auto-detect）**：根据 `item.name`（含中英文别名、缩写）解析到对应图标 ID，无需用户手工配置。
- 提供**手动覆盖（manual override）**：用户可在编辑项目时打开图标选择器，锁定一个具体图标 ID；清空选择则回到自动模式。
- **完全离线**：所有图标作为 SVG 资源在构建时打包进 bundle，不引入任何运行时 CDN 或外部请求（遵循零后端默认态原则）。
- **向后兼容**：现有 localStorage 数据（`finance-dashboard-items-v2`）不变 key、不破坏结构，`icon` 字段为可选新增。

本特性不改变 4 大分类骨架、不改变树形数据模型、不引入新的 localStorage key。

## Glossary

- **Icon_System**: 本特性涉及的整体图标子系统，包含数据字段、匹配逻辑、渲染组件、选择器 UI。
- **Icon_Catalog**: 在编译期静态生成的图标注册表，每条记录包含 `{ id, displayName, aliases, tone, render }`，在 `src/lib/item-icons/` 内。
- **Icon_ID**: Icon_Catalog 中每个图标的稳定字符串标识（如 `"wechat"`、`"icbc"`、`"btc"`、`"apple"`、`"generic-cash"`），持久化到 `item.icon`。
- **Icon_Matcher**: 纯函数 `matchIcon(name: string, category: Category): string`，输入项目名与分类，输出 Icon_ID；无副作用、SSR 安全。
- **Brand_Icon**: Icon_Catalog 中代表具体真实品牌的图标（如 `wechat`、`alipay`、`cmb`、`btc`、`eth`、`apple`）。
- **Generic_Icon**: Icon_Catalog 中代表分类兜底用途的通用图标，使用 `lucide-react` 组件（`generic-cash` → `Wallet`，`generic-investment` → `TrendingUp`，`generic-frozen` → `Snowflake`，`generic-liability` → `CreditCard`）。
- **Initial_Avatar**: 当 Icon_Matcher 未命中任何 Brand_Icon 且用户也未指定 Generic_Icon 时，使用的最终兜底：以项目名首字符（或首个汉字）构成的圆形色块。
- **Item_Icon_Field**: `Item` 接口上新增的可选字段 `icon?: string`，取值为 Icon_ID 或 `undefined`（表示自动模式）。
- **Icon_Picker**: 在项目编辑行内触发的图标选择 UI 组件，列出 Icon_Catalog 全部条目 + 「自动匹配」选项。
- **Item_Row**: 在 `CategorySection` 或 `AllItemsSection` 中渲染的单行项目。

## Requirements

### Requirement 1: 扩展数据模型，新增可选 icon 字段

**User Story:** 作为用户，我希望我对某个项目手动选择的图标能跨刷新保存，并且不会破坏我已有的本地数据，以便图标偏好与现有资金数据长期共存。

#### Acceptance Criteria

1. THE Icon_System SHALL 在 `src/lib/finance-store.ts` 的 `Item` 接口上新增可选字段 `icon?: string`。
2. WHEN `Item_Icon_Field` 的值是 `undefined`，THE Icon_System SHALL 将该项目视为自动模式，由 Icon_Matcher 在渲染时解析图标。
3. WHEN `Item_Icon_Field` 的值是非空字符串，THE Icon_System SHALL 将该值作为 Icon_ID 直接查找 Icon_Catalog，并跳过 Icon_Matcher。
4. WHEN 从 localStorage `finance-dashboard-items-v2` 读取历史 `Item` 数据且该数据不含 `icon` 字段，THE Icon_System SHALL 在内存中保持 `icon` 为 `undefined`（进入自动模式）且不主动回写 localStorage；仅当用户触发显式保存（`add` / `update` / `remove` / `replaceAll`）时才允许序列化后的结构写回 localStorage。
5. WHEN `replaceAll` 或导入 JSON 使用不含 `icon` 字段的数据，THE Icon_System SHALL 接受该数据且将每条 Item 的 `icon` 规范化为 `undefined`。
6. WHEN 导出 JSON（`ExportMenu`）时一条 `Item` 的 `icon` 字段为 `undefined`，THE Icon_System SHALL 在输出中省略该键而非写入 `null` 或空串。
7. IF 从 localStorage 读取到的 `icon` 字段不是字符串类型（例如 `number`、`object`），THEN THE Icon_System SHALL 将该条 Item 的 `icon` 规范化为 `undefined` 且不抛出异常。

### Requirement 2: 本地打包的内置图标库

**User Story:** 作为用户，我希望应用在完全离线的环境下也能显示品牌图标，以便不依赖网络、不泄漏我的资产结构到任何外部服务。

#### Acceptance Criteria

1. THE Icon_Catalog SHALL 以 TypeScript 模块形式在 `src/lib/item-icons/` 下静态声明，每条目包含 `id`（Icon_ID）、`displayName`（用于 Icon_Picker 和 `aria-label`）、`aliases`（字符串数组）、`tone`（oklch 颜色字符串）、`render`（返回 `ReactNode` 的函数）。
2. THE Icon_Catalog SHALL 至少包含以下中国主流银行 Brand_Icon：工商银行、建设银行、农业银行、中国银行、交通银行、招商银行、浦发银行、平安银行、民生银行、光大银行、兴业银行、中信银行、华夏银行、广发银行、邮储银行、北京银行、宁波银行。
3. THE Icon_Catalog SHALL 至少包含以下第三方支付 Brand_Icon：微信（WeChat Pay）、支付宝（Alipay）、云闪付（UnionPay）、PayPal。
4. THE Icon_Catalog SHALL 至少包含以下加密货币 Brand_Icon：Bitcoin（BTC）、Ethereum（ETH）、Tether（USDT）、USD Coin（USDC）、BNB、Solana（SOL）。
5. THE Icon_Catalog SHALL 至少包含以下美股 Brand_Icon：Apple（AAPL）、Microsoft（MSFT）、Alphabet/Google（GOOGL）、Amazon（AMZN）、Meta（META）、Tesla（TSLA）、NVIDIA（NVDA）、Berkshire Hathaway（BRK）。
6. THE Icon_Catalog SHALL 至少包含以下 Generic_Icon：`generic-cash`（使用 `lucide-react` 的 `Wallet`）、`generic-investment`（`TrendingUp`）、`generic-frozen`（`Snowflake`）、`generic-liability`（`CreditCard`）、`generic-stock`（`LineChart`）、`generic-crypto`（`Bitcoin`）、`generic-bank`（`Landmark`）、`generic-fund`（`PieChart`）、`generic-realestate`（`Home`）、`generic-gold`（`Coins`）。
7. THE Icon_Catalog SHALL 不依赖运行时网络请求，所有 Brand_Icon 的 `render` 函数 SHALL 返回内联 SVG 或来自已打包的 React 组件。
8. THE Icon_Catalog SHALL 在 `typeof window === "undefined"` 的 SSR 环境下可被安全引用且不抛出异常。
9. FOR ALL entries in Icon_Catalog, THE Icon_System SHALL 保证 `id` 在整个目录中唯一。
10. IF 使用了一个在 Icon_Catalog 中不存在的 Icon_ID 去查找，THEN THE Icon_System SHALL 返回分类对应的 Generic_Icon 而非抛出异常。

### Requirement 3: 按项目名称自动匹配图标

**User Story:** 作为用户，我希望新建项目时输入「招行」「微信」「BTC」「AAPL」就能自动得到对应的图标，以便不用每次都手动挑选。

#### Acceptance Criteria

1. THE Icon_Matcher SHALL 是 `src/lib/item-icons/matcher.ts` 中导出的纯函数 `matchIcon(name: string, category: Category): string`，无副作用、无 `Date.now()`、无 `Math.random()`、SSR 安全。
2. WHEN `name` 经过 trim 和小写规范化后等于某条 Icon_Catalog 条目的 `displayName`（同样规范化）或 `aliases` 中任意一项，THE Icon_Matcher SHALL 返回该条目的 Icon_ID。
3. WHEN 多条 Icon_Catalog 条目同时命中时，THE Icon_Matcher SHALL 优先返回 `aliases` 中**完整字符串相等**的条目，其次返回**包含关系**中别名较长的条目。
4. THE Icon_Matcher SHALL 为每个中国主流银行 Brand_Icon 至少支持以下别名形式：官方全称（如「招商银行」）、常见简称（如「招行」）、英文缩写（如「CMB」）。
5. THE Icon_Matcher SHALL 为 WeChat 至少支持别名 `"微信"`、`"微信支付"`、`"wechat"`、`"wechat pay"`、`"wxpay"`。
6. THE Icon_Matcher SHALL 为 Alipay 至少支持别名 `"支付宝"`、`"alipay"`、`"alı"` 形式外的标准拉丁拼写。
7. THE Icon_Matcher SHALL 为 Bitcoin 至少支持别名 `"比特币"`、`"bitcoin"`、`"btc"`。
8. THE Icon_Matcher SHALL 为 Ethereum 至少支持别名 `"以太坊"`、`"以太币"`、`"ethereum"`、`"eth"`。
9. THE Icon_Matcher SHALL 为每个美股 Brand_Icon 至少支持：品牌英文名（如 `"apple"`）、中文译名（如 `"苹果"`）、股票代码（如 `"AAPL"`）。
10. WHEN `name` 没有命中任何 Brand_Icon 条目，THE Icon_Matcher SHALL 根据 `category` 返回对应的 Generic_Icon ID（`cash` → `generic-cash`，`investment` → `generic-investment`，`frozen` → `generic-frozen`，`liability` → `generic-liability`）。
11. FOR ALL inputs `(name, category)`, THE Icon_Matcher SHALL 在同一进程内的重复调用返回相同 Icon_ID（确定性）。
12. FOR ALL inputs `(name, category)`, THE Icon_Matcher SHALL 保证返回的 Icon_ID 存在于 Icon_Catalog 中（即 `matchIcon` 的输出永远可被渲染）。
13. IF `name` 为空串或只含空白字符，THEN THE Icon_Matcher SHALL 返回该 `category` 对应的 Generic_Icon ID。

### Requirement 4: 手动图标选择与回到自动模式

**User Story:** 作为用户，我希望在编辑项目时可以从一个图标列表里挑一个喜欢的图标，也能一键恢复到根据名称自动识别，以便在自动匹配不准或我想个性化时有控制权。

#### Acceptance Criteria

1. THE Icon_Picker SHALL 在 `CategorySection` 的 `EditRow` 中以按钮形式出现，按钮上显示当前项目的解析图标。
2. WHEN 用户点击 Icon_Picker 触发按钮，THE Icon_Picker SHALL 展开一个分组列表，按「自动匹配」「通用」「银行」「支付」「加密货币」「美股」分组显示全部 Icon_Catalog 条目。
3. WHEN 用户在 Icon_Picker 中选择「自动匹配」，THE Icon_System SHALL 将该 `Item` 的 `icon` 字段设置为 `undefined` 并触发 `update`。
4. WHEN 用户在 Icon_Picker 中选择一个具体 Icon_ID，THE Icon_System SHALL 将该 `Item` 的 `icon` 字段设置为该 Icon_ID 并触发 `update`。
5. THE Icon_Picker SHALL 提供一个文本搜索输入框，WHEN 搜索框输入非空字符串，THE Icon_Picker SHALL 仅显示 `displayName` 或 `aliases` 包含该子串（大小写不敏感）的条目。
6. WHILE Icon_Picker 打开，THE Icon_Picker SHALL 将当前选中的条目以高亮边框标识。
7. WHEN 用户使用 `AddRow` 新增项目时输入 `name`，THE Icon_System SHALL 在输入框左侧实时显示 `matchIcon(name, category)` 的结果作为图标预览，且该预览不修改 `icon` 字段（保持 `undefined`）。

### Requirement 5: CategorySection 树行渲染图标

**User Story:** 作为用户，我希望在 4 个分类卡片的树形项目列表中，每一行左侧都有一个清晰的图标，让我一眼分辨「这是招行卡还是工行卡」。

#### Acceptance Criteria

1. THE Icon_System SHALL 在 `CategorySection.TreeRow` 中，在展开/收起箭头之后、项目名之前渲染一个 24×24 像素的图标容器。
2. WHEN `Item_Icon_Field` 为 `undefined`，THE Icon_System SHALL 在 Item_Row 左侧渲染 `matchIcon(item.name, item.category)` 对应的图标。
3. WHEN `Item_Icon_Field` 指向一个有效的 Icon_ID，THE Icon_System SHALL 在 Item_Row 左侧渲染该 Icon_ID 对应的图标。
4. WHEN 渲染的图标是 Brand_Icon，THE Icon_System SHALL 以 `color-mix(in oklab, {icon.tone} 14%, transparent)` 作为容器背景，图标本体使用 `icon.tone` 着色。
5. WHEN 渲染的图标是 Generic_Icon，THE Icon_System SHALL 以所在分类的 `CATEGORY_META[category].tone` 作为着色。
6. THE Icon_System SHALL 在子项目（`depth >= 1`）的 Item_Row 中将图标容器尺寸降级为 20×20 像素以保持视觉层级。
7. THE Icon_System SHALL 保证现有 `EditRow`、`AddRow`、展开/收起箭头、项目名、金额、操作按钮在加入图标后的水平排列顺序不发生跳动。

### Requirement 6: AllItemsSection 汇总行渲染图标

**User Story:** 作为用户，我希望在「全部项目」汇总视图里也能看到图标，这样跨分类看时视觉识别度和分类卡片一致。

#### Acceptance Criteria

1. THE Icon_System SHALL 在 `AllItemsSection.AllTreeRow` 中按与 `CategorySection.TreeRow` 相同的顺序和尺寸规则渲染图标（根项目 24×24，子项目 20×20）。
2. WHEN `AllItemsSection` 的某一行所属 `item.category` 与其图标的隐含分类不一致（例如用户在「现金」分类中手动选了 `btc`），THE Icon_System SHALL 尊重用户选择、直接按所选 Icon_ID 渲染，不做任何类别一致性纠正或警告。
3. THE Icon_System SHALL 保证 `AllItemsSection` 的分类徽标（`meta.label`）在加入图标后仍显示在项目名之后、不与图标重叠。

### Requirement 7: 未命中图标的兜底策略

**User Story:** 作为用户，我希望哪怕我输入的项目名系统完全不认识，也不会出现空白或报错，以便每一行都至少有一个可识别的符号。

#### Acceptance Criteria

1. WHEN Icon_Matcher 返回的是 Generic_Icon ID 且用户未手动选择 Brand_Icon，THE Icon_System SHALL 在图标容器中显示该 Generic_Icon 的 `lucide-react` 组件。
2. WHERE 用户显式勾选「仅在命中 Brand_Icon 时显示图标，否则显示首字母头像」的未来设置项（非本特性范围），THE Icon_System SHALL 继续按 Generic_Icon 默认方案渲染（本特性不提供该开关）。
3. IF Icon_Catalog 的 `render` 函数在渲染时抛出异常，THEN THE Icon_System SHALL 捕获异常、降级到 Initial_Avatar 并通过 `console.warn` 输出一次提示（不重复污染日志）。
4. WHEN 需要渲染 Initial_Avatar，THE Icon_System SHALL 取 `item.name` 去除空白后的首个字符（若首字符是 ASCII 字母则大写）作为头像内容。
5. WHEN 需要渲染 Initial_Avatar，THE Icon_System SHALL 使用 `CATEGORY_META[item.category].tone` 作为背景色（色透明度 14%）和文字色。
6. IF `item.name` 为空串或只含空白，THEN THE Icon_System SHALL 在 Initial_Avatar 中显示 `lucide-react` 的 `HelpCircle` 图标而非空内容。

### Requirement 8: 视觉一致性与可访问性

**User Story:** 作为使用屏幕阅读器或暗色模式的用户，我希望图标不破坏阅读体验，和整体设计语言一致。

#### Acceptance Criteria

1. THE Icon_System SHALL 为每个图标容器设置 `role="img"` 及 `aria-label={displayName}`，且图标内部的 `<svg>` 使用 `aria-hidden="true"`。
2. THE Icon_System SHALL 在图标容器上使用 `rounded-lg` 的圆角，与 `SummaryCards` 中现有指标图标容器保持视觉一致。
3. THE Icon_System SHALL 使用 oklch 颜色空间定义所有 Brand_Icon 的 `tone` 字段，不提供 sRGB（`#rrggbb` / `rgb()`）回退；若运行环境不支持 oklch，THE Icon_System SHALL 让浏览器按 CSS 失败回退机制继承 `currentColor`，不做运行时特性检测或 JS 层回退注入。
4. WHEN 浏览器处于暗色模式（`html[data-theme="dark"]` 或 CSS `prefers-color-scheme: dark`），THE Icon_System SHALL 保持图标容器相对于文字至少 3:1 的对比度。
5. THE Icon_System SHALL 保证加入图标后 `CategorySection` 和 `AllItemsSection` 的每行垂直总高度变化不超过 8 像素（现值约 40 像素）。
6. IF 用户通过屏幕阅读器聚焦到包含 `aria-label` 的图标容器，THEN THE Icon_System SHALL 发出一次简洁语音（即 `displayName`）、不重复宣读项目名。

### Requirement 9: 零后端与离线保证

**User Story:** 作为注重隐私的用户，我希望引入图标不会使应用从「纯离线 + 零账号」变成需要加载外部 CDN 或发起外部请求的应用。

#### Acceptance Criteria

1. THE Icon_System SHALL 不在运行时发起任何 `fetch`、`XMLHttpRequest`、`Image` 预加载或 WebSocket 连接获取图标资源。
2. THE Icon_System SHALL 不在任何 HTML/CSS/JS 中引用 `http://` 或 `https://` 开头的图标 URL（`data:` URI 允许）。
3. THE Icon_System SHALL 不向 localStorage 新增额外的 key，所有图标选择持久化仅通过现有 `finance-dashboard-items-v2` 下的 `Item.icon` 字段完成。
4. WHEN 构建生产包（`vite build`），THE Icon_System 引入的新增总资源体积 SHALL 不超过 120KB（gzip 后），以避免首屏负担过重。
5. THE Icon_System SHALL 不引入任何新的 npm 依赖（只使用已有的 `lucide-react` + 内联 SVG）。

### Requirement 10: 迁移与兼容约束（显式）

**User Story:** 作为早期用户，我希望已存在的资金数据（可能有几个月历史）在升级后完全不丢、不变形，也不会因为 icon 字段改变 `updatedAt` 或触发快照变动。

#### Acceptance Criteria

1. THE Icon_System SHALL 不修改 `useFinance` 的 `add` / `update` / `remove` / `replaceAll` 函数签名的任何既有参数顺序与默认值。
2. WHEN 用户仅更改 `Item.icon` 而未修改名称、金额、币种或备注，THE Icon_System SHALL 通过现有 `update(id, patch)` 接口传入 `{ icon }` 补丁，使 `updatedAt` 按现有语义更新（即图标切换视为一次编辑）。
3. THE Icon_System SHALL 不修改 `buildSnapshot`、`SnapshotItem` 的字段（`id` / `name` / `category` / `cnyAmount` / `parentId`），`icon` 字段不进入历史快照。
4. IF 历史快照中的某条 `SnapshotItem.id` 在当前 `Item[]` 中已不存在（对应 item 已被删除），THEN `ComparisonPanel` / `DiffItems` 渲染该条目时 THE Icon_System SHALL 根据该快照条目的 `name` + `category` 调用 Icon_Matcher 得到兜底图标；由于 Icon_Matcher 始终返回 Icon_Catalog 中有效的 Icon_ID（参见 Requirement 3.10 / 3.12），该行 SHALL 始终渲染 Generic_Icon 或匹配到的 Brand_Icon，绝不留空白。
5. THE Icon_System SHALL 不引入对 `categoryMeta` 常量的修改，4 大分类的 `tone` / `label` / `description` 保持不变。

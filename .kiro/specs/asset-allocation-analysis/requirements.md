# Requirements Document

## Introduction

AllocationSection 是 My Money Hub 首页的一张新卡片，为用户提供资产配置结构的可视化分析（Roadmap P0-B）。组件内部通过 tabs 提供三个视图：`分类占比`（四大类环形图）、`项目 Treemap`（所有 item 按金额矩形化 + 集中度提醒）、`目标 vs 实际`（用户自设目标百分比与实际的偏差对比）。

该特性严格遵守 Roadmap 决策原则：保住零后端默认态、不破坏"一眼看懂净资产"、固定 4 大类不动、数据模型向后兼容。数据源复用 `useFinance()` + `summarize()` + `buildTree()` + `calcItemTotal()`，不引入新的运行时依赖（`recharts` 和 `shadcn/ui` Tabs/Dialog/Slider/Progress 已在项目中）。

负债处理约定：占比分析（分类占比、Treemap、目标 vs 实际）基于**资产侧**口径，即 `cash + investment + frozen`，负债不参与占比基数，单独以"总负债"数值展示或通过文案说明"占比不含负债"。

## Glossary

- **AllocationSection**: 新增业务组件 `src/components/finance/AllocationSection.tsx`，首页卡片，内部含 Tabs 容器。
- **Asset_Base**: 占比计算基数，等于 `summarize(items, rates)` 返回值中的 `cash + investment + frozen`（即 `broad`），不含 `liability`。
- **Category_Share_View**: `分类占比` tab，使用 `recharts` 的 PieChart 以环形（donut）形式展示 cash / investment / frozen / liability 四类的金额与百分比。
- **Item_Treemap_View**: `项目 Treemap` tab，把所有 item（调用 `buildTree` 后的根节点 + 递归展开或直接使用 flat items 的 `calcItemTotal`）按 CNY 金额绘制矩形。
- **Target_Compare_View**: `目标 vs 实际` tab，展示用户目标百分比与实际占比的对比条与偏差。
- **Allocation_Target**: 用户自设的目标百分比对象，形如 `{ investment: number, cash: number, frozen: number }`，三项之和为 100（整数百分比）。
- **Target_Storage_Key**: localStorage key `finance-dashboard-allocation-target-v1`，独立于 `finance-dashboard-items-v2` 与 `finance-dashboard-rates-v1`。
- **Concentration_Threshold**: 集中度阈值，固定值 20%（相对于 Asset_Base 的占比），超过则在 Treemap 中高亮并给出文案提醒。
- **Deviation**: 目标与实际的偏差，定义为 `actual_percent - target_percent`，正数表示超配，负数表示欠配。
- **System**: 即 AllocationSection 组件及其子视图，在下文要求中统一用该名。

## Requirements

### Requirement 1: AllocationSection 容器与首页集成

**User Story:** 作为 My Money Hub 用户，我希望在首页看到一张资产配置分析卡片，可以在三个视图之间切换，这样我就能从多个角度理解自己的资产结构，而不影响原有的净资产速览。

#### Acceptance Criteria

1. THE AllocationSection SHALL 渲染为一张独立的卡片（复用 `card` 组件样式），位于首页 `SummaryCards` 之后、且位于 `CategorySection` 与 `AllItemsSection` 之间或 `AllItemsSection` 之后的位置。
2. THE AllocationSection SHALL 使用 `shadcn/ui` 的 `Tabs` 组件在内部提供三个标签：`分类占比`、`项目 Treemap`、`目标 vs 实际`，默认激活 `分类占比`。
3. THE AllocationSection SHALL 通过 `useFinance()` 获取 `items`、`rates`、`ready`，并通过 `summarize(items, rates)` 与 `buildTree(items)` + `calcItemTotal` 派生所需展示数据，不引入新的 localStorage key 用于资产数据。
4. WHILE `ready` 为 `false`，THE AllocationSection SHALL 渲染 skeleton 占位或保持空容器，不渲染图表。
5. IF 所有资产类金额（cash + investment + frozen）之和为 0，THEN THE AllocationSection SHALL 在三个 tab 内分别渲染中文空态文案（例如"暂无资产数据，先去添加几项吧"），不渲染 recharts 图表。
6. THE AllocationSection SHALL 不修改 `SummaryCards` 的位置或样式，首屏净资产卡片的可见性保持不变。
7. THE AllocationSection SHALL 在 SSR 环境下安全渲染，所有访问 `window` / `localStorage` 的代码通过 `typeof window === "undefined"` 守卫或置于 `useEffect` 中。

### Requirement 2: 分类占比视图（Category_Share_View）

**User Story:** 作为 My Money Hub 用户，我希望看到现金 / 投资 / 冻结 / 负债四类在我资产中的占比，这样我就能判断自己的资产结构是否健康。

#### Acceptance Criteria

1. THE Category_Share_View SHALL 使用 `recharts` 的 `PieChart` 渲染环形图（`innerRadius > 0`），展示 `summarize()` 返回的 `cash`、`investment`、`frozen` 三类的 CNY 金额。
2. THE Category_Share_View SHALL 在图例或环形图周围以中文标签 + 金额 + 百分比（保留 1 位小数）的形式同时展示四类信息，其中百分比基数为 Asset_Base。
3. THE Category_Share_View SHALL 单独展示负债（liability）总额数值，以"总负债：¥X"的文案形式呈现，并明确标注"占比基数不含负债"。
4. THE Category_Share_View SHALL 使用与 `CATEGORY_META` 中 `tone` 字段一致的颜色（`var(--cat-cash)` / `var(--cat-investment)` / `var(--cat-frozen)`）为每类扇区着色。
5. IF Asset_Base 为 0 且 liability 不为 0，THEN THE Category_Share_View SHALL 渲染文案"当前仅有负债，暂无资产占比可展示"，不渲染 PieChart。
6. WHEN 用户鼠标悬停在环形图扇区上，THE Category_Share_View SHALL 显示 tooltip，tooltip 内包含分类中文名、CNY 金额、占 Asset_Base 的百分比。
7. THE Category_Share_View SHALL 在移动端（宽度 < 640px）保持图表可读：通过 `ResponsiveContainer` 或等价方式使图表宽高自适应容器。

### Requirement 3: 项目 Treemap 视图（Item_Treemap_View）

**User Story:** 作为 My Money Hub 用户，我希望一眼看出哪些具体项目在我资产中占比最大，并收到集中度过高的提醒，这样我就能及时发现资产过度集中在单一项目的风险。

#### Acceptance Criteria

1. THE Item_Treemap_View SHALL 使用 `recharts` 的 `Treemap` 渲染所有 item 的占比矩形，矩形面积正比于该 item 的 CNY 金额。
2. THE Item_Treemap_View SHALL 的数据来源为 `buildTree(items)` 返回的**根节点**，每个根节点的金额使用 `calcItemTotal(item, rates)` 计算（即包含子项合计），以避免父子同时计入导致的重复计数。
3. THE Item_Treemap_View SHALL 只纳入 category 为 `cash` / `investment` / `frozen` 的 item，负债 item 不在 Treemap 中渲染。
4. THE Item_Treemap_View SHALL 为每个矩形显示项目中文名称与占比百分比（保留 1 位小数），百分比基数为 Asset_Base；当矩形尺寸过小无法容纳文字时，允许仅保留 tooltip。
5. WHEN 某个根节点的 CNY 金额占 Asset_Base 的比例大于 Concentration_Threshold（20%），THE Item_Treemap_View SHALL 将该矩形高亮（例如使用 `var(--destructive)` 或其他强调色边框/描边）。
6. WHEN 存在至少一个占比超过 Concentration_Threshold 的项目，THE Item_Treemap_View SHALL 在图表上方或下方渲染一段中文提醒文案，例如"以下项目占比超过 20%：{项目名列表}，资产集中度较高"。
7. WHEN 用户鼠标悬停在 Treemap 矩形上，THE Item_Treemap_View SHALL 显示 tooltip，tooltip 内包含项目名、分类中文名、CNY 金额、占 Asset_Base 的百分比。
8. IF Asset_Base 为 0，THEN THE Item_Treemap_View SHALL 渲染与 Requirement 1.5 一致的空态文案，不渲染 Treemap。
9. THE Item_Treemap_View SHALL 使用与 item 所属分类一致的颜色填充矩形（参考 `CATEGORY_META` 的 `tone` 字段）。

### Requirement 4: 目标 vs 实际视图（Target_Compare_View）

**User Story:** 作为 My Money Hub 用户，我希望能设定自己的目标资产配置（投资 / 现金 / 冻结三项百分比），并看到当前实际占比与目标的偏差，这样我就能知道离理想结构还有多远。

#### Acceptance Criteria

1. THE Target_Compare_View SHALL 从 localStorage 的 Target_Storage_Key 读取 Allocation_Target；当 key 不存在或解析失败，THE Target_Compare_View SHALL 使用默认值 `{ investment: 60, cash: 30, frozen: 10 }`。
2. THE Target_Compare_View SHALL 展示 `investment`、`cash`、`frozen` 三类的三行对比，每行包含：分类中文名、"目标 X%"、"实际 Y%"、"偏差 ±Z%"（保留 1 位小数），以及一个可视化对比条（可使用 `Progress` 或双色条）。
3. THE Target_Compare_View SHALL 将 Deviation 的正值（实际超配）与负值（实际欠配）以不同颜色或符号区分，例如超配用 `var(--cat-investment)` 或 `+` 号，欠配用 `var(--cat-liability)` 或 `-` 号。
4. THE Target_Compare_View SHALL 提供一个"编辑目标"按钮，点击后打开 `shadcn/ui` Dialog，Dialog 内使用 `Slider` 或 `Input` 让用户调整三个分类的百分比。
5. WHILE 编辑目标 Dialog 打开，THE Target_Compare_View SHALL 实时计算三项之和并显示"合计：X%"；当合计不等于 100 时，保存按钮保持禁用态并显示中文提示"三项之和必须为 100%"。
6. WHEN 用户在 Dialog 中点击"保存"且三项之和等于 100，THE Target_Compare_View SHALL 将新的 Allocation_Target 序列化为 JSON 写入 Target_Storage_Key，关闭 Dialog，并立即用新值刷新对比条。
7. WHEN 用户在 Dialog 中点击"取消"或关闭 Dialog，THE Target_Compare_View SHALL 丢弃未保存的修改，保持 Target_Storage_Key 中的原值不变。
8. IF Asset_Base 为 0，THEN THE Target_Compare_View SHALL 将三行的"实际 Y%"显示为 `0.0%`，偏差等于 `-目标%`，并允许正常编辑目标。
9. THE Target_Compare_View SHALL 的所有 localStorage 访问在 SSR 环境下被守卫（`typeof window === "undefined"` 或 `useEffect` 内）。
10. THE Target_Compare_View SHALL 不包含"负债目标"编辑项；文案中应说明"负债不参与目标配置"。

### Requirement 5: 数据完整性与数值计算

**User Story:** 作为 My Money Hub 用户，我希望 AllocationSection 展示的百分比与金额与顶部 `SummaryCards` 的数字一致，这样我才能信任这张图的结论。

#### Acceptance Criteria

1. THE System SHALL 的所有金额展示使用 `formatMoney` 辅助函数，保持与项目其它组件一致的格式。
2. THE System SHALL 的 Asset_Base 定义与 `summarize()` 返回的 `broad` 字段（即 `cash + investment + frozen`）一致，不得自行重新计算以避免漂移。
3. THE System SHALL 的 Treemap 金额来源于 `calcItemTotal`（对 `buildTree` 的根节点），确保与 `CategorySection` 展示的分类合计一致。
4. WHEN 百分比相加因四舍五入导致显示总和不等于 100%（例如 33.3% + 33.3% + 33.3% = 99.9%），THE System SHALL 允许该显示误差，不对原始数值进行强制归一化。
5. IF 目标百分比存储中任一分类值不在 `[0, 100]` 范围内或不是整数，THEN THE Target_Compare_View SHALL 视为数据损坏，使用 Requirement 4.1 的默认值覆盖并重新写入。
6. IF 目标百分比存储中三项之和不等于 100，THEN THE Target_Compare_View SHALL 视为数据损坏，使用 Requirement 4.1 的默认值覆盖并重新写入。

### Requirement 6: 样式、文案与代码规范

**User Story:** 作为 My Money Hub 的维护者，我希望 AllocationSection 的代码风格与现有组件保持一致，这样后续维护与审阅成本更低。

#### Acceptance Criteria

1. THE System SHALL 的所有 UI 文案使用简体中文。
2. THE System SHALL 的代码注释使用英文。
3. THE System SHALL 的 TypeScript / TSX 代码使用双引号、尾逗号、最大行宽 100 字符，与 Prettier 配置一致。
4. THE System SHALL 的所有 src 内部 import 使用 `@/` 路径别名。
5. THE System SHALL 不修改 `finance-store.ts` 中已有的数据类型、localStorage key、函数签名；如需新增 helper，应以独立函数或独立文件形式存在。
6. THE System SHALL 不修改 `src/components/ui/` 下的 shadcn/ui 组件；Tabs / Dialog / Slider / Progress 通过直接导入使用。
7. THE System SHALL 不向 `finance-dashboard-items-v2` 或 `finance-dashboard-rates-v1` 写入任何新字段，固定 4 大类不变，保持数据模型向后兼容。

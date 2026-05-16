# Implementation Plan: 资产配置分析（AllocationSection）

## Overview

按 `design.md` 决策，本次改动为 **两个新文件 + 一处最小修改**：

- 新增 `src/lib/allocation-target.ts`：`AllocationTarget` 类型、常量、`isValidTarget` 校验、`load`/`save`、`useAllocationTarget` hook
- 新增 `src/components/finance/AllocationSection.tsx`：Tabs 外壳 + 三个内部子视图（`CategoryShareView` / `ItemTreemapView` / `TargetCompareView`）+ `TargetEditDialog`，以及 `EmptyState` / `formatPercent` 两个本文件内 helper
- 修改 `src/routes/index.tsx`：在 `CategorySection` 网格之后、`AllItemsSection` 之前插入一行 `<AllocationSection items={items} rates={rates} />`

**本项目当前无测试框架**（design.md §11）。按 YAGNI，本轮不引入 vitest / fast-check。设计中的 Correctness Properties（design §10）暂作为规格文档层面的约束，通过 `isValidTarget` 类型守卫、复用 `summarize` / `calcItemTotal`、根节点过滤等实现姿态在代码里落地。如果未来正式接入测试框架，再回填属性测试。

## Tasks

- [x] 1. 创建 Target 的类型、存储与 hook 模块
  - [x] 1.1 新建 `src/lib/allocation-target.ts`
    - 导出 `AllocationTarget` 接口（`investment` / `cash` / `frozen`，均为 integer 百分比）
    - 导出常量 `TARGET_STORAGE_KEY = "finance-dashboard-allocation-target-v1"` 与 `DEFAULT_TARGET = { investment: 60, cash: 30, frozen: 10 }`
    - 实现 `isValidTarget(x: unknown): x is AllocationTarget`：三字段均为 `Number.isInteger`、位于 `[0, 100]` 闭区间、且 `investment + cash + frozen === 100`
    - 实现 `loadAllocationTarget()`：`typeof window === "undefined"` → 返回 `DEFAULT_TARGET`；key 缺失 / `JSON.parse` 抛错 / `isValidTarget` 不通过 → 调用 `saveAllocationTarget(DEFAULT_TARGET)` 并返回 `DEFAULT_TARGET`
    - 实现 `saveAllocationTarget(t: AllocationTarget)`：`typeof window === "undefined"` 早返回；否则 `localStorage.setItem(TARGET_STORAGE_KEY, JSON.stringify(t))`，外层 `try/catch` 吞掉 QuotaExceededError（与 `useSnapshots` 的降级风格一致）
    - 实现 `useAllocationTarget(): [AllocationTarget, (t: AllocationTarget) => void]`：首次渲染返回 `DEFAULT_TARGET`（SSR 稳定），`useEffect` 内调用 `loadAllocationTarget()` 并 `setState`；`setTarget` 同步更新 state 与 localStorage
    - 文件风格：英文注释、双引号、尾逗号、最大行宽 100，所有内部 import 使用 `@/` 别名
    - _Requirements: 4.1, 4.6, 4.9, 5.5, 5.6, 6.2, 6.3, 6.4, 6.5_
    - _Design: §1（文件结构决策）、§4（`allocation-target.ts` 细节）、§6（SSR 守卫）、§7（错误/边界处理）_

- [x] 2. 搭建 AllocationSection 容器骨架
  - [x] 2.1 新建 `src/components/finance/AllocationSection.tsx`，实现 Tabs 外壳与共享派生
    - 对外导出 `export function AllocationSection({ items, rates }: { items: Item[]; rates: ExchangeRates })`
    - 外层用 `card` 风格容器（参考 `CategorySection` / `AllItemsSection`），内层使用 `@/components/ui/tabs` 的 `Tabs` / `TabsList` / `TabsTrigger` / `TabsContent`，三个 trigger 值分别为 `"category"` / `"treemap"` / `"target"`，`defaultValue="category"`
    - 组件顶层用 `useMemo(..., [items, rates])` 一次性派生：
      - `s = summarize(items, rates)`
      - `catTotals = { cash: s.cash, investment: s.investment, frozen: s.frozen }`
      - `liability = s.liability`
      - `assetBase = s.broad`
      - `roots = buildTree(items)`
    - 在同文件内实现本地 helper（不对外导出）：
      - `function EmptyState({ children }: { children: ReactNode })`：居中灰色文案占位，用于三个子视图共享
      - `function formatPercent(n: number): string`：保留 1 位小数 + `"%"`，对负数输入返回非负字符串（符号由外层显式拼接），参见 design §10 Property 5 的非负展示约束
    - 三个子视图 `CategoryShareView` / `ItemTreemapView` / `TargetCompareView` 先以函数骨架 + `return null` 占位，由后续任务填实；通过 props 向下传递派生数据，不在子视图里再次 `summarize`
    - 文件风格：英文注释、双引号、尾逗号、UI 文案中文；import 全部 `@/` 别名
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6, 5.1, 5.2, 6.1, 6.3, 6.4, 6.5, 6.7_
    - _Design: §1（单文件内部结构）、§2（数据流）、§6（SSR 策略）_

- [x] 3. 实现 CategoryShareView（分类占比视图）
  - [x] 3.1 在 `AllocationSection.tsx` 内填实 `CategoryShareView` 子视图
    - 入参：`{ catTotals, liability, assetBase }`
    - 使用 `recharts` 的 `ResponsiveContainer`（`width="100%" height={280}`）+ `PieChart` + `Pie`，`innerRadius="55%"`、`outerRadius="80%"`、`paddingAngle={2}`、`labelLine={false}`
    - 三个扇区数据项（`cash` / `investment` / `frozen`），通过 `<Cell fill={CATEGORY_META[cat].tone} />` 着色；**不**重新定义颜色常量，仅引用 `CATEGORY_META`
    - 自定义 `Tooltip`：内容为 `分类中文名 · 金额（formatMoney） · formatPercent(金额 / assetBase * 100) of Asset_Base`
    - `Legend`：渲染 cash / investment / frozen 三行（中文标签 + 金额 + 百分比），并额外渲染 `liability` 一行（信息性展示，不进入占比基数）
    - 在图表外独立一行以 `text-muted-foreground` + `text-xs` 展示：`总负债：{formatMoney(liability)} · 占比基数不含负债`
    - 空态分支：
      - `assetBase === 0 && liability === 0` → `<EmptyState>暂无资产数据，先去添加几项吧</EmptyState>`
      - `assetBase === 0 && liability > 0` → `<EmptyState>当前仅有负债，暂无资产占比可展示</EmptyState>`（且仍渲染总负债数值文案）
    - 金额展示统一使用 `formatMoney`；百分比统一使用 `formatPercent`
    - _Requirements: 1.5, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 5.1, 5.4_
    - _Design: §3.1（CategoryShareView）、§5（颜色映射）、§7（边界处理）_

- [x] 4. 实现 ItemTreemapView（项目 Treemap + 集中度 banner）
  - [x] 4.1 在 `AllocationSection.tsx` 内填实 `ItemTreemapView` 子视图
    - 入参：`{ roots, rates, assetBase }`
    - 子视图内部用 `useMemo` 过滤掉 `category === "liability"` 的根节点，对剩余每个根节点计算 `{ name, size: calcItemTotal(r, rates), category: r.category, tone: CATEGORY_META[r.category].tone, percent: size / assetBase }`
    - 定义并引用本文件局部常量 `const CONCENTRATION_THRESHOLD = 0.20`
    - 计算 `hot = data.filter(d => d.percent > CONCENTRATION_THRESHOLD)`；若非空，在图表上方渲染集中度 banner：`lucide-react` 的 `AlertTriangle` 图标（`var(--destructive)` 色）+ 文案 `以下项目占比超过 20%：{hot.map(h => h.name).join("、")}，资产集中度较高`
    - 使用 `recharts` 的 `Treemap`，外层包 `ResponsiveContainer`（`width="100%" height={320}`），参数：`dataKey="size"`、`aspectRatio={4/3}`、`stroke="var(--background)"`
    - 传入自定义 `content` renderer（SVG `<g>` + `<rect>` + `<text>`）：
      - `fill = entry.tone`
      - `stroke = percent > CONCENTRATION_THRESHOLD ? "var(--destructive)" : "var(--background)"`
      - `strokeWidth = percent > CONCENTRATION_THRESHOLD ? 2 : 1`
      - 仅在矩形 `width > 60 && height > 28` 时渲染两行文字：`name` 与 `formatPercent(percent * 100)`，否则不渲染文字（tooltip 兜底）
    - 自定义 `Tooltip`：`项目名 · CATEGORY_META[category].label · formatMoney(size) · formatPercent(percent * 100)`
    - 空态分支：`assetBase === 0` → `<EmptyState>暂无资产数据，先去添加几项吧</EmptyState>`
    - 注意**只**遍历 `roots`，不再下钻子节点，避免父子双计（design §10 Property 4）
    - _Requirements: 1.5, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 5.1, 5.3, 5.4_
    - _Design: §3.2（ItemTreemapView）、§5（颜色映射）、§7（边界处理）_

- [x] 5. 检查点 - 前两个 Tab 可交付
  - Ensure all tests pass, ask the user if questions arise.
  - 本项目无自动化测试；改由静态检查 + 手动验证：
    - 运行 `bun run lint`，读取完整输出，确认 0 error（warning 可评估）
    - 运行 `bun run build`，读取完整输出，确认生产构建成功，未出现 `localStorage is not defined` / `window is not defined` 等 SSR 错误
    - 浏览器打开 `/`，切换 `分类占比` / `项目 Treemap`，按 design §7 表格逐行确认：正常态、`assetBase === 0 && liability > 0` 空态、全空态、集中度 banner 触发文案
  - 若发现问题，回到 3.1 或 4.1 定位根因再修，避免打补丁

- [x] 6. 实现 TargetCompareView + TargetEditDialog
  - [x] 6.1 在 `AllocationSection.tsx` 内填实 `TargetCompareView` 子视图
    - 入参：`{ catTotals, assetBase }`
    - 使用 `useAllocationTarget()` 获取 `[target, setTarget]`
    - 在组件本地维护 `editOpen: boolean` 控制 Dialog 显隐
    - 按 `["investment", "cash", "frozen"]` 顺序派生 `rows`，每行字段：
      - `targetPct = target[cat]`
      - `actualPct = assetBase > 0 ? catTotals[cat] / assetBase * 100 : 0`
      - `deviation = actualPct - targetPct`
      - `tone = CATEGORY_META[cat].tone`
    - 每行 UI：色点（背景色 = `tone`）+ `CATEGORY_META[cat].label` + `目标 {targetPct}%` + `<Progress value={actualPct} className="flex-1" />`（进度条颜色可通过内联 style 或 Tailwind arbitrary value 注入 `tone`）+ `实际 {formatPercent(actualPct)}` + 偏差 span
    - 偏差符号展示：`deviation >= 0 ? "+" : "−"` + `formatPercent(Math.abs(deviation))`；`deviation > 0` 使用涨色（与 `SummaryCards` 保持一致的 `var(--cat-investment)`），`deviation < 0` 使用跌色（`var(--cat-liability)`），`deviation === 0` 使用 `muted-foreground`
    - 底部 `p.text-xs.text-muted-foreground`：`负债不参与目标配置`
    - 右上/末尾渲染 `Button` `编辑目标`，`onClick={() => setEditOpen(true)}`
    - `<TargetEditDialog open={editOpen} onOpenChange={setEditOpen} target={target} onSave={setTarget} />`
    - _Requirements: 4.1, 4.2, 4.3, 4.8, 4.9, 4.10, 5.1, 5.4, 6.1, 6.3, 6.4_
    - _Design: §3.3（TargetCompareView）、§5（偏差符号颜色）、§7（边界处理）_

  - [x] 6.2 在 `AllocationSection.tsx` 内填实 `TargetEditDialog`
    - 签名：`function TargetEditDialog({ open, onOpenChange, target, onSave }: { open: boolean; onOpenChange: (v: boolean) => void; target: AllocationTarget; onSave: (t: AllocationTarget) => void })`
    - 使用 `@/components/ui/dialog` 的 `Dialog` / `DialogContent` / `DialogHeader` / `DialogTitle` / `DialogFooter`，`open` / `onOpenChange` 受控
    - 内部 `const [draft, setDraft] = useState<AllocationTarget>(target)`；`useEffect(() => { if (open) setDraft(target); }, [open, target])` 确保每次打开都用最新值初始化
    - 对 `investment` / `cash` / `frozen` 三项循环渲染：`Label` + `Slider`（`min={0} max={100} step={1} value={[draft[cat]]} onValueChange={([v]) => setDraft({ ...draft, [cat]: v })}`）+ `Input`（`type="number"`，`onChange` 读取并 clamp 到 `Math.max(0, Math.min(100, Math.trunc(Number(e.target.value) || 0)))`）
    - 派生 `sum = draft.investment + draft.cash + draft.frozen`；`valid = sum === 100`
    - 展示 `合计：{sum}%`；当 `!valid` 时追加 `var(--destructive)` 色提示 `三项之和必须为 100%`
    - `DialogFooter`：
      - `取消` 按钮（`variant="ghost"`）→ `onOpenChange(false)`，不改 target
      - `保存` 按钮 → `disabled={!valid}`，点击时 `onSave(draft); onOpenChange(false);`
    - ESC / 遮罩关闭由 `Dialog` 默认行为处理，一律走 `onOpenChange(false)` 丢弃 `draft`
    - _Requirements: 4.4, 4.5, 4.6, 4.7, 6.1, 6.3, 6.6_
    - _Design: §3.3（TargetEditDialog）、§7（边界处理）_

- [x] 7. 将 AllocationSection 接入首页
  - [x] 7.1 修改 `src/routes/index.tsx`
    - 新增 import 行：`import { AllocationSection } from "@/components/finance/AllocationSection";`
    - 在现有 `{ready && (<>...</>)}` 块内、`CategorySection` 网格容器之后、`AllItemsSection` 容器之前插入：
      ```tsx
      <div className="mt-8">
        <AllocationSection items={items} rates={rates} />
      </div>
      ```
    - **不**改动 `SummaryCards`、header、footer、`Toaster` 的位置与样式；不改动现有 `ready` 守卫结构
    - _Requirements: 1.1, 1.6, 1.7, 6.4, 6.5, 6.7_
    - _Design: §8（对 `index.tsx` 的最小侵入）_

- [x] 8. 最终检查点 - 静态检查 + 手动验证
  - Ensure all tests pass, ask the user if questions arise.
  - 按 sp-principles `Evidence over claims` 要求，实际执行并读取完整输出：
    - `bun run lint` → 0 error
    - `bun run build` → 生产构建通过，SSR 环节不抛异常
  - 浏览器 `bun run preview` 打开 `/`，手动验证清单（逐项勾）：
    - Tabs 默认激活 `分类占比`（R1.2）
    - `分类占比`：正常态颜色 / tooltip / 百分比 / 总负债文案 / `assetBase=0 && liability>0` 空态 / 全空态（R2.x, R1.5）
    - `项目 Treemap`：正常态颜色按分类 / 面积正比金额 / tooltip / 矩形文字随尺寸省略 / 集中度 banner 有无切换（手动造一项 >20%） / 全空态（R3.x, R1.5）
    - `目标 vs 实际`：默认值 `60/30/10`；`Asset_Base=0` 时实际=0%、偏差=`-target%` 且仍可编辑；Dialog 合计=100 才能保存；取消 / ESC / 遮罩关闭都不落盘；保存后即时刷新并刷新页面后值仍保留（R4.x）
    - SSR / hydration：首次 reload 无 `localStorage is not defined` 报错，无明显图表闪烁
    - `SummaryCards` 位置与样式未变（R1.6）
  - 如任一项不符，回到对应任务定位根因，不做表面修补

## Notes

- 本轮**不**引入测试框架，Correctness Properties（design §10）作为规格文档约束，通过类型守卫 / 复用 `summarize` / 过滤根节点等实现姿态保证；未来接入 vitest + fast-check 可再回填对应属性测试
- 每个任务都引用具体 Requirement 子条与 Design 章节，便于审阅追溯
- 任务 5 / 8 是检查点，用于在半程与收尾各做一次全量静态 + 手动验证，符合 sp-principles `Evidence over claims`
- 任务 3.1 / 4.1 / 6.1 / 6.2 都写入同一个文件 `AllocationSection.tsx`，因此在 Dependency Graph 中必须串行，不能同 wave 并行，避免写入冲突

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1"] },
    { "id": 1, "tasks": ["3.1"] },
    { "id": 2, "tasks": ["4.1"] },
    { "id": 3, "tasks": ["6.1"] },
    { "id": 4, "tasks": ["6.2"] },
    { "id": 5, "tasks": ["7.1"] }
  ]
}
```

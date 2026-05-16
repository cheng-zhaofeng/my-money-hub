# WATCH·BOARD — 美股关注列表 & 个人资金看板

一个纯本地、零后端的个人财务工具，包含两个独立模块：

- **赛道地图** — 美股 watchlist 的赛道分组 + 4 档热度可视化 + 拖拽排序
- **资金看板** — 多币种资产总览（现金 / 投资 / 冻结 / 负债）

所有数据存储在浏览器 localStorage，不上传任何信息到服务器。

---

## 快速开始

### 环境要求

- [Bun](https://bun.sh/) ≥ 1.0
- Node.js ≥ 18（Bun 自带，无需额外安装）

### 安装 & 运行

```bash
# 克隆仓库
git clone https://github.com/YOUR_USERNAME/my-money-hub.git
cd my-money-hub

# 安装依赖
bun install

# 启动开发服务器
bun run dev
```

打开 http://localhost:5173 即可使用。

### 构建生产版本

```bash
bun run build
bun run preview   # 本地预览生产构建
```

### 部署到 Cloudflare Workers

```bash
npx wrangler deploy
```

---

## 功能概览

### 赛道地图（默认 Tab）

| 功能 | 说明 |
|---|---|
| 赛道分组 | 16 个预置赛道（AI 硬件、太空、量子计算等），可自由增删改 |
| 4 档热度 | HOT / HIGH / MID / BASE，每档有独立配色和视觉标识 |
| 拖拽排序 | 拖拽赛道卡片改变顺序；拖拽股票在赛道间移动或在赛道内排序 |
| 分组过滤 | 创建自定义分组（如"核心持仓"），快速切换查看子集 |
| 搜索 & 筛选 | 按 ticker / 公司名搜索，按热度档位过滤 |
| 明暗主题 | 默认深色，右上角一键切换亮色 |

### 资金看板

| 功能 | 说明 |
|---|---|
| 四大分类 | 现金 / 投资 / 冻结 / 负债，子项目无限嵌套 |
| 多币种 | CNY / USD / HKD，实时汇率一键获取 |
| 汇总指标 | 净资产、可动用资产、广义资产、负债 |
| 历史快照 | 自动记录每次打开时的资产快照，趋势折线图 |
| 资产配置 | 环形图展示分类占比 |
| 导入导出 | JSON / CSV / PDF |

---

## 数据隐私

- **资金看板数据**（余额、账户名）：仅存在浏览器 localStorage，代码仓库中不包含任何真实财务数据
- **赛道地图数据**（股票 ticker、赛道名）：预置在代码中作为 seed 数据（公开信息），首次打开时写入 localStorage
- 后续在浏览器中的修改都只影响 localStorage，不会回写到代码

---

## 技术栈

| 层面 | 技术 |
|---|---|
| 框架 | TanStack Start (React 19 + SSR) |
| 路由 | TanStack Router (file-based) |
| 样式 | Tailwind CSS v4 + 自定义 CSS 变量 |
| 组件 | shadcn/ui (Radix primitives) |
| 拖拽 | @dnd-kit/core + @dnd-kit/sortable |
| 表单 | react-hook-form + zod |
| 图表 | recharts |
| 构建 | Vite 7 |
| 部署 | Cloudflare Workers (Wrangler) |
| 包管理 | Bun |

---

## 项目结构

```
src/
├── routes/
│   ├── __root.tsx              # 根布局、错误处理
│   ├── index.tsx               # 主页面（顶栏 + Tab 切换）
│   ├── history.tsx             # 历史快照页
│   └── preview.tsx             # 预览页
├── components/
│   ├── sector-watch/           # 赛道地图模块
│   │   ├── SectorWatchView.tsx # 容器（sidebar + main + DnD）
│   │   ├── SectorBlock.tsx     # 赛道卡片（sortable + droppable）
│   │   ├── StockChip.tsx       # 股票行（draggable）
│   │   ├── GroupBar.tsx        # 侧边栏分组列表
│   │   ├── StockEditDialog.tsx # 股票编辑弹窗
│   │   ├── SectorEditDialog.tsx# 赛道管理弹窗
│   │   └── GroupEditDialog.tsx # 分组编辑弹窗
│   ├── finance/                # 资金看板模块
│   │   ├── SummaryCards.tsx    # 汇总卡片
│   │   ├── CategorySection.tsx # 分类区块（树形 CRUD）
│   │   ├── AllItemsSection.tsx # 全部项目汇总
│   │   ├── AllocationSection.tsx # 资产配置分析
│   │   └── ExportMenu.tsx      # 导入导出
│   └── ui/                     # shadcn/ui 基础组件
├── lib/
│   ├── sector-watch-store.ts   # 赛道地图数据层（类型 + CRUD + hook）
│   ├── finance-store.ts        # 资金看板数据层
│   └── utils.ts                # 工具函数
├── hooks/
│   └── use-theme.ts            # 明暗主题切换 hook
└── styles.css                  # 设计系统（CSS 变量 + sw-* 组件样式）
```

---

## 常用命令

```bash
bun run dev       # 开发服务器（HMR）
bun run build     # 生产构建
bun run preview   # 预览生产构建
bun run lint      # ESLint 检查
bun run format    # Prettier 格式化
```

---

## 自定义 Seed 数据

如果你想修改首次加载时的预置赛道和股票，编辑 `src/lib/sector-watch-store.ts` 中的 `SEED_SECTORS` 数组：

```ts
const SEED_SECTORS: readonly SeedSectorEntry[] = [
  [0, "太空", true, [
    ["RKLB", "hot"],
    ["SPACEX", "hot"],
    // ...
  ]],
  // ...
];
```

格式：`[order, 赛道名, builtin, [[ticker, heat, name?, sortOrder?], ...]]`

修改后重新 build 即可。已有用户的 localStorage 数据不受影响（只有首次访问或清除 localStorage 后才会重新 seed）。

---

## License

MIT

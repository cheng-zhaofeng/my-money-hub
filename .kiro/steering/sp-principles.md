# Superpowers 核心原则（always-on 精简版）

> 来源：[obra/superpowers](https://github.com/obra/superpowers)。这份文件是原框架多条 skill 的"总纲精简版"，每次对话都会注入。详细版本见 `sp-*.md` 的 manual steering 文件（`#sp-xxx` 触发）。

## 五条铁律

### 1. Evidence over claims（证据先于断言）

在宣称"测试通过 / 构建成功 / bug 已修"之前，**必须本轮实际跑过相应命令并读过输出**。不要用 "should"、"probably"、"looks correct" 代替验证。上一次的运行结果不算。

### 2. Root cause before fix（先找根因再动手）

遇到 bug / 测试失败 / 非预期行为时，禁止直接打补丁。先完成：读错误信息 → 稳定复现 → 查最近改动 → 追数据流到源头。**症状修补是失败**，不是效率。

### 3. Test-first intent（测试先行的意图）

对实现类工作，先想清楚"怎么验证它对了"再写代码。本项目当前无测试框架时，至少要：

- 写完改动前，明确一句话描述验收标准（"当 X 时，Y 应当 Z"）
- 修 bug 时先想清楚"哪种输入能重现这个 bug"

如果决定引入正式测试框架（vitest 等），遵循 Red-Green-Refactor 纪律，详见 `#sp-tdd`。

### 4. YAGNI + DRY

- **YAGNI**：不要实现"未来可能要用"的功能。只做本次任务需要的。
- **DRY**：重复出现三次再抽象，不要为想象的复用提前设计。
- 拒绝"顺手"：不做计划外的重构、不改无关代码、不加未被要求的 flag。

### 5. One question at a time

需要向用户澄清时，一次只问一个问题，优先给选项而非开放式提问。

## 完成前自检（verification gate）

任何"完成声明"前，自问并在回复中体现：

1. 我本轮是否真的运行了验证命令？（或改动纯文档，无需运行）
2. 我是否读了它的完整输出？
3. 输出是否**证明**了我要声明的状态？

任何一条是否 → 先去验证，再做声明。详见 `#sp-verify`。

## 红旗信号（出现任一，立即停手）

- "估计可以"、"应该没问题"、"看起来对"
- "先这样 quick fix，回头再看"
- "我知道这违反 TDD，但这次情况特殊"
- 已经尝试 3+ 次修复仍然失败 → 质疑架构，不要加第 4 次补丁
- 改动规模远大于任务描述 → 停下来跟用户对齐

## 与 Kiro 原生流程的衔接

- Kiro 的 **spec workflow**（requirements → design → tasks）自动覆盖 brainstorming + writing-plans 的位置，但这些 steering 里的"分段呈现、YAGNI、无占位符"等原则在 Kiro 的 spec 生成过程中同样适用。
- Kiro 的 **bugfix workflow** 内置 bug condition 方法论，和 `sp-systematic-debugging` 的 Phase 1 高度一致，可以相互补强。
- 执行 tasks 阶段时 Kiro 用 `spec-task-execution` subagent，相当于 `subagent-driven-development`，不需要额外配置。

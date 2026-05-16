---
inclusion: manual
---

# Requesting Code Review（请求代码评审）

> 适用时机：完成一个 task / 一个主要功能、合并到主分支之前、卡住想要第二视角时。用 `#sp-review` 激活。
> 与 Kiro 关系：Kiro 的 orchestrator + `spec-task-execution` 已在每个 task 之间有机制性的 review 点。本文件适用于"阶段性里程碑结束后、merge 前"的人工或 subagent 评审。

## 核心原则

> **早评审、常评审。**

评审是第三方视角。评审者收到**精心构造的上下文**——不是你对话的全部历史。这让评审者专注在"产出本身"，也让你自己的上下文留给继续干活。

## 何时必须评审

- Kiro 每个 task 完成之后（`spec-task-execution` 已内建）
- 完成一个主要 feature 后
- 合并到 main 之前

**可选但有价值：**

- 卡住时（新鲜视角）
- 重构前（baseline 检查）
- 修完复杂 bug 之后

## 如何请求评审

### 1. 拿 git SHA

```bash
BASE_SHA=$(git rev-parse HEAD~1)   # 或 origin/main
HEAD_SHA=$(git rev-parse HEAD)
```

### 2. 派发 code reviewer subagent

在 Kiro 里可用 `invoke_sub_agent`（`name: "general-task-execution"`），prompt 大致结构：

```markdown
You are a code reviewer. Review the changes between {BASE_SHA} and {HEAD_SHA}.

## What was built

{一句话描述}

## Requirements / Plan

{贴出对应的 spec / task / plan 链接或原文摘要}

## Your job

Read the diff. Evaluate against requirements. Report issues by severity:

- **Critical**: 阻断 merge 的正确性 / 安全 / 数据损失类问题
- **Important**: 合并前应修的质量 / 可维护性问题
- **Minor**: 可以后续处理的优化建议

Also highlight **Strengths**（真诚地指出做得好的部分）。

End with: **Assessment: Ready to proceed** 或 **Assessment: Issues must be fixed**.
```

### 3. 根据反馈行动

- **Critical：** 立即修
- **Important：** 合并前修
- **Minor：** 记下留待后续
- **评审错了：** 有理有据反驳，贴代码 / 测试证明它 work

## 评审 checklist（reviewer 视角）

一个好的评审覆盖：

### 正确性

- 代码是否实现了 spec 所要求的？
- 有没有实现 spec **没**要求的？（YAGNI violation）
- Edge case / error 路径处理了吗？
- 类型、API 契约和调用方一致吗？

### 测试

- 关键行为有测试吗？
- 测试是在测真实行为，还是测 mock / 实现细节？
- 测试失败信息清晰吗？
- 有没有"先写代码后补测试"的痕迹（测试一上来就 pass、过于贴合实现）？

### 可维护性

- 文件职责清晰吗？单一职责？
- 命名准确？无缩写歧义？
- 有没有重复代码该抽？（注意 DRY 的门槛：重复 3 次以上再抽）
- 复杂逻辑有注释说"为什么"（不是"是什么"）吗？

### 风格一致

- 沿用了项目既有的 pattern 吗？
- 引入了新模式？是否有必要？
- 符合 Prettier / ESLint 规则吗？

### 安全与可靠性

- 用户输入有验证吗？
- 外部调用（网络、localStorage）失败了怎么办？
- Secret / PII 有没有被日志 / 报错泄露？

## 一个真实例子

```
[刚完成 Task 2: 添加验证函数]

You: 让我先请求 review 再继续。

BASE_SHA=a7981ec
HEAD_SHA=3df7661

[派发 code reviewer subagent]
  Description: 加了 verifyIndex() 和 repairIndex()，支持 4 类问题
  Plan: docs/superpowers/plans/feat-deployment.md 的 Task 2
  Base: a7981ec
  Head: 3df7661

[Subagent 返回]:
  Strengths: 架构清晰、测试真实
  Issues:
    Important: 缺少进度提示
    Minor: interval 是 magic number 100
  Assessment: Ready to proceed

You: [修进度提示]
[继续 Task 3]
```

## 红旗

**不要：**

- 因为"简单"跳过评审
- 忽略 Critical 问题
- 带着未修的 Important 问题继续
- 跟有理有据的技术反馈硬杠

**评审错了怎么办：**

- 带技术理由反驳
- 贴出工作代码 / 测试证明
- 请求 reviewer 澄清 / 提供反例

## 本项目特化

在 Kiro 里可以这样请求评审：

```
（这是给你自己 orchestrator 的 prompt 模板）

调用 invoke_sub_agent：
  name: "general-task-execution"
  prompt: |
    你是 code reviewer。评审当前分支 {BASE_SHA}..{HEAD_SHA} 的改动。

    项目上下文：
    - TanStack Start + React 19 SSR
    - TypeScript strict
    - Tailwind v4 + shadcn/ui
    - localStorage 单一数据层（src/lib/finance-store.ts）

    Requirements / Plan：
    {贴 spec 或 plan 原文}

    按严重度（Critical / Important / Minor）分类报告。
    结尾给 Assessment: Ready to proceed / Issues must be fixed。
```

评审 subagent 用独立上下文，这样你的主对话不会被它的长输出污染。

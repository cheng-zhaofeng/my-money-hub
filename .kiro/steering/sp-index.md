---
inclusion: manual
---

# Superpowers 索引与使用指南

> 用 `#sp-index` 激活以查看本列表。或者直接激活下面任何一个 `#sp-xxx` 使用对应能力。
> 来源：[obra/superpowers](https://github.com/obra/superpowers)，按本项目 / Kiro 实际情况改写。

## 一览

| 文件                  | 触发                | 加载时机 | 什么时候用                                           |
| --------------------- | ------------------- | -------- | ---------------------------------------------------- |
| `sp-principles.md`    | 自动（always-on）   | 每次对话 | 核心原则总纲，已经持续在起作用                       |
| `sp-brainstorming.md` | `#sp-brainstorming` | 手动     | 把粗糙想法打磨成设计时                               |
| `sp-writing-plans.md` | `#sp-writing-plans` | 手动     | 设计转实施计划时（或约束 Kiro 生成 tasks.md 的质量） |
| `sp-tdd.md`           | `#sp-tdd`           | 手动     | 决定引入测试框架 / 按 TDD 纪律开发新功能时           |
| `sp-debug.md`         | `#sp-debug`         | 手动     | 遇到 bug / 测试失败 / 非预期行为时                   |
| `sp-review.md`        | `#sp-review`        | 手动     | 任务收尾 / PR 前 / 给已有代码做审查                  |
| `sp-verify.md`        | `#sp-verify`        | 手动     | 长任务收尾、强制跑完整验证时                         |
| `sp-index.md`         | `#sp-index`         | 手动     | 就是这份文件                                         |

## 推荐使用流程

### 场景 A：要开发一个新功能

1. 聊想法阶段 → `#sp-brainstorming`，把需求、约束、方案聊清楚
2. 设计定了，准备开 Kiro spec → 正常走 Kiro 的 `feature-requirements-first-workflow` 或 `feature-design-first-workflow`，让它生成 requirements → design → tasks
3. 拿到 tasks.md 后如果觉得质量不够（有占位符、步骤粗） → `#sp-writing-plans`，让 Kiro 按这份规则重写 tasks
4. 实现阶段 → Kiro orchestrator 按顺序派给 `spec-task-execution`，已自带 subagent-driven 流程
5. 每个任务结束，可选 `#sp-review` 加一道独立审查
6. 功能收尾 → `#sp-verify` 强制跑一遍 build / lint / 测试

### 场景 B：修一个 bug

1. `#sp-debug` 先走四阶段根因调查
2. 根因定位后开 Kiro 的 `bugfix-workflow`（它本身基于 bug condition 方法论，和 `sp-debug` 的 Phase 1 天然契合）
3. 如果决定引入回归测试 → 附加 `#sp-tdd`
4. 修完 → `#sp-verify`

### 场景 C：已经有现成代码想做一次审查

直接 `#sp-review`，提供 diff 范围或相关文件路径。

### 场景 D：只是聊个小问题 / 小改动

不激活任何 manual 规则。`sp-principles.md` 里的五条铁律（Evidence / Root cause / Test-first intent / YAGNI / One question at a time）已经在起作用，够用。

## 和 Kiro 原生能力的分工

| Kiro 原生                                      | 对应 superpowers              | 关系                                        |
| ---------------------------------------------- | ----------------------------- | ------------------------------------------- |
| Spec workflow（requirements → design → tasks） | brainstorming + writing-plans | Kiro 已覆盖，sp-\* 作为质量准则叠加         |
| `spec-task-execution` subagent + orchestrator  | subagent-driven-development   | Kiro 已覆盖，无需额外迁移                   |
| Bugfix workflow（bug condition methodology）   | systematic-debugging          | Kiro 已覆盖，sp-debug 作为手动 debug 的守则 |
| Hooks（pre/post tool / task）                  | —                             | Kiro 原生，superpowers 没有对应能力         |
| Steering（always / manual / fileMatch）        | Skills 的装载机制             | Kiro 自己的 skill 机制                      |

**结论：不要把 superpowers 的 skill 直接往 Kiro 里搬。** 正确做法就是这份目录里这套"原则 → manual 触发"的结构。

## 未迁移的原 skill 和理由

- `using-superpowers` — meta，Kiro 自己有 skill 装载机制
- `using-git-worktrees` — 和 Kiro 的 spec / task 流程无关
- `finishing-a-development-branch` — 同上
- `subagent-driven-development` / `executing-plans` — Kiro orchestrator 已是这个形态
- `dispatching-parallel-agents` — 被 Kiro 的 wave-based 并行调度覆盖
- `receiving-code-review` — 合并到 `sp-code-review.md` 的"对反馈的态度"一节
- `writing-skills` — 只有在写 Kiro power 时才有用，需要时单独处理

## 如果以后要加新规则

- 高频、轻量、与 Kiro 不冲突 → `inclusion: always`
- 场景化、略重、需要主动决定触发 → `inclusion: manual`，文件名 `sp-xxx.md`
- 只对某类文件生效 → `inclusion: fileMatch`（目前没用到）
- 更新这份索引

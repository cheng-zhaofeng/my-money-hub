---
inclusion: manual
---

# Writing Plans（写实施计划）

> 适用时机：设计已被 approve，需要把工作拆成可执行任务清单。用 `#sp-writing-plans` 激活。
> 与 Kiro 关系：Kiro 的 spec workflow 的 tasks 阶段就是在做这件事。这份文件用于"当你要手写一个 plan.md（而不是走完整 spec workflow）"或"你在写 Kiro tasks 时想更严格地遵守 superpowers 规格"的场景。

## 核心原则

写计划要假设执行者是个**有技术但毫无项目背景、没有审美、不爱写测试的初级工程师**。要让他照着做就能交付。

具体到每个 step：

- 准确的文件路径
- 完整的代码块（不是伪代码不是描述）
- 明确的命令 + 预期输出
- 2-5 分钟可以完成的粒度

## Plan 文档结构

保存位置：`docs/superpowers/plans/YYYY-MM-DD-<feature-name>.md`

**标准头部：**

```markdown
# [功能名] Implementation Plan

**Goal:** [一句话：这个计划交付什么]

**Architecture:** [2-3 句话：采用什么思路]

**Tech Stack:** [用到的关键库 / 框架]

---
```

## File Structure（先锁定结构再拆任务）

在进入任务清单之前，先列出本次会新建 / 修改哪些文件、每个文件的职责。这一步锁定解耦决策：

- 每个文件承担**一个清晰职责**
- 一起变化的代码**放一起**，按职责拆而不是按技术层拆
- 在既有代码库里，**沿用现有模式**；不要擅自大改
- 如果正在动的文件已经过大，可以把"拆分"作为本 plan 的一部分

## Task 粒度（Bite-Sized）

**每个 step 就是一个动作，2-5 分钟能干完：**

- "写失败测试" = 1 step
- "跑测试确认它失败" = 1 step
- "写最小实现让测试通过" = 1 step
- "跑测试确认通过" = 1 step
- "commit" = 1 step

一个 task 包含 3-6 个这样的 step。

## 标准 Task 模板

```markdown
### Task N: [组件名]

**Files:**

- Create: `exact/path/to/file.ts`
- Modify: `exact/path/to/existing.ts:123-145`
- Test: `tests/exact/path/to/file.test.ts`

- [ ] **Step 1: 写失败测试**

\`\`\`typescript
test('specific behavior', () => {
const result = fn(input);
expect(result).toBe(expected);
});
\`\`\`

- [ ] **Step 2: 跑测试确认失败**

Run: `bun test path/to/file.test.ts`
Expected: FAIL（function not defined）

- [ ] **Step 3: 写最小实现**

\`\`\`typescript
export function fn(input: string): string {
return expected;
}
\`\`\`

- [ ] **Step 4: 跑测试确认通过**

Run: `bun test path/to/file.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

\`\`\`bash
git add path/to/file.ts tests/path/to/file.test.ts
git commit -m "feat: add specific behavior"
\`\`\`
```

## 禁止占位符（Plan Failures）

以下写法就是 plan 的**失败**，绝不允许：

- "TBD" / "TODO" / "implement later" / "fill in details"
- "Add appropriate error handling" / "add validation" / "handle edge cases"（没写具体要加什么）
- "Write tests for the above"（没给实际测试代码）
- "Similar to Task N"（重复写代码，执行者可能乱序读）
- 只描述要做什么、不展示怎么做（代码步骤必须有代码块）
- 引用从未定义过的类型 / 函数 / 方法

## 自查 Checklist（写完 plan 后）

**1. Spec coverage：** 过一遍设计文档每一段 / 每条需求，能不能在 plan 里指出对应 task？列出任何漏项。

**2. Placeholder scan：** 在自己的 plan 里搜 "TBD"、"TODO"、"later"、"handle"、"appropriate" 这些红旗词，有就就地修。

**3. Type consistency：** 早期 task 里定义的函数签名 / 属性名 / 类型，后续 task 引用时必须一致。Task 3 叫 `clearLayers()`、Task 7 写 `clearFullLayers()` = 未来的 bug。

发现问题就地修，不需要二次 review。

## 本项目特化约定

本项目的技术栈（Bun / TanStack Start / Vite / Tailwind v4 / TypeScript strict）下，plan 中的命令默认用：

- 安装依赖：`bun add <pkg>` / `bun add -d <pkg>`
- 运行开发服务器：`bun run dev`（长时命令，**背景运行**）
- 构建验证：`bun run build`
- Lint / Format：`bun run lint` / `bun run format`
- 测试：本项目**当前没有测试框架**。若 plan 要写测试，第一个 task 必须是"引入测试框架"——推荐 Vitest（与 Vite 同生态）
- 路径别名：一律用 `@/...` 而非相对路径

每个 task 的验证 step 都要写清"看到什么输出算通过"。

## 执行交接

Plan 写完并 commit 后，两种执行方式：

1. **交给 Kiro 的 spec 执行器**：把 plan 转成 Kiro tasks.md（或直接以 `tasks.md` 为入口），用 Kiro 的 `spec-task-execution` subagent 逐条执行（相当于 superpowers 的 subagent-driven-development）。**推荐**。
2. **手工逐条执行**：人按 checkbox 打勾，每 1-2 task 做一次验证点。

## 禁止事项

- 不要留任何占位符 / 模糊描述 / "后面再说"
- 不要假设执行者懂项目背景（他不懂）
- 不要把多个动作塞进一个 step（一个 step 一件事）
- 不要在 plan 里提到未在 plan 内定义的类型 / 函数

---
inclusion: manual
---

# Test-Driven Development

> 用 `#sp-tdd` 激活。本项目当前**没有测试框架**；激活这条规则通常意味着你接受引入 vitest / bun test 的设置成本，换取后续长期的信心。如果本次只是改文档 / 纯视觉 / 一次性脚本，**不要**激活它。

## 核心原则

**Write the test first. Watch it fail. Write minimal code to pass.**

如果你没有亲眼看到测试失败，你就不知道它到底在测什么。

## Iron Law

```
没有失败的测试，就没有生产代码。
```

先写了代码、后补测试？**删掉重来**。不保留、不"参考"、不"改造"——`rm` 是 `rm`。

理由：测试后补会立刻通过，而通过了什么都证明不了——可能测错东西、可能测实现细节、可能漏边界。你从没看见它抓到过 bug。

## Red-Green-Refactor 循环

### RED — 写失败的测试

- 一个测试只测一个行为
- 命名清晰描述行为（"retries failed operations 3 times" 而不是 "test1"）
- 用真实代码，不要 mock（除非不可避免）

**好：**

```typescript
test("retries failed operations 3 times", async () => {
  let attempts = 0;
  const op = () => {
    attempts++;
    if (attempts < 3) throw new Error("fail");
    return "success";
  };
  const result = await retryOperation(op);
  expect(result).toBe("success");
  expect(attempts).toBe(3);
});
```

**坏：**

```typescript
test("retry works", async () => {
  const mock = jest.fn().mockRejectedValueOnce().mockResolvedValueOnce("ok");
  await retryOperation(mock);
  expect(mock).toHaveBeenCalledTimes(3);
});
```

（命名模糊、在测 mock 而不是代码）

### Verify RED — 亲眼看它失败（强制）

跑测试，确认：

- **是失败（FAIL），不是错误（ERROR）**
- 失败信息是你期望的那个
- 失败原因是"功能未实现"，不是手滑 typo

测试**通过了**？说明你在测既有行为，改测试。
测试**报错了**？先修错误，直到它正确地失败。

### GREEN — 写最小代码

最简单能让测试过的代码。别多写一行。

**好：**

```typescript
async function retryOperation<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; i < 3; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i === 2) throw e;
    }
  }
  throw new Error("unreachable");
}
```

**坏：**

```typescript
async function retryOperation<T>(
  fn: () => Promise<T>,
  options?: {
    maxRetries?: number;
    backoff?: "linear" | "exponential";
    onRetry?: (n: number) => void;
  },
): Promise<T> {
  /* YAGNI */
}
```

不要顺手加功能、不要顺手重构别处、不要"改善"超出测试范围的东西。

### Verify GREEN — 亲眼看它通过（强制）

跑测试，确认：

- 新测试通过
- 其他测试还在通过
- 输出干净（无报错、无警告）

测试**失败**？改代码，不是改测试。
**其他测试挂了**？立刻修，不要累积。

### REFACTOR — 清理（保持绿灯）

只有在绿灯状态下才重构：

- 去重
- 改名
- 抽 helper

不要在 refactor 阶段加新行为。保持所有测试绿。

### 重复

下一个失败测试，下一个特性。

## 好测试的三条标准

| 指标             | 好               | 坏                                                  |
| ---------------- | ---------------- | --------------------------------------------------- |
| **Minimal**      | 一个测试测一件事 | `test("validates email and domain and whitespace")` |
| **Clear**        | 名字描述行为     | `test("test1")`                                     |
| **Shows intent** | 展示期望的 API   | 绕着实现细节转                                      |

## 常见借口的反驳

| 借口                       | 现实                                                                     |
| -------------------------- | ------------------------------------------------------------------------ |
| "太简单了不用测"           | 简单代码也会坏。写个测试 30 秒。                                         |
| "改天补测试"               | 补的测试立刻通过，什么都证明不了。                                       |
| "我已经手动测过所有边界"   | 手动测试是一次性的，没记录、无法复跑、高压下会漏。                       |
| "删掉 X 小时的工作太浪费"  | 沉没成本。保留没测过的代码是技术债。                                     |
| "TDD 太教条，我是在务实"   | TDD **就是**务实：它在 commit 前就抓到 bug，比生产环境 debug 快得多。    |
| "测试后补也能达到同样目的" | 不能。测试后补回答"这代码在做什么"，测试先行回答"这代码**应该**做什么"。 |
| "保留着当参考，我先写测试" | 你会去"参考"它——那就是测试后补。删掉就是删掉。                           |

## 红旗信号（出现 = 停手重来）

- 代码先于测试
- 测试立刻通过（说明没看过失败）
- 说不清楚测试为什么失败
- "这次情况特殊"
- "保留着做参考"
- "已经花了 X 小时，删了可惜"
- "TDD 是精神不是仪式"

**全部等于：删代码，重来。**

## 验收清单

- [ ] 每个新函数 / 方法都有测试
- [ ] 每个测试都亲眼看过失败
- [ ] 失败是因为"功能未实现"，不是 typo
- [ ] 实现是满足测试的最小代码
- [ ] 所有测试通过
- [ ] 输出干净
- [ ] 测试用真实代码，mock 仅在不可避免时
- [ ] 边界 / 错误路径覆盖

## 卡住时

| 卡点             | 出路                                             |
| ---------------- | ------------------------------------------------ |
| 不知道怎么写测试 | 先写"我期望的调用方式"，再写断言；还不行，问用户 |
| 测试太复杂       | 设计太复杂，简化接口                             |
| 要 mock 一大堆   | 耦合太重，用依赖注入                             |
| Setup 巨长       | 抽 helper；还长，重新设计                        |

## 和本项目的配合

- 本项目还没装测试框架。激活这条规则通常对应"我要开始加测试"的决策。
- 建议走 **vitest**（和 Vite 生态原生配合）或 **bun test**（package manager 已经是 bun）。
- 装好后在 `package.json` 里补 `"test": "vitest"` 或 `"test": "bun test"`，在 plan 里把跑测试的确切命令写死。
- 当前 `finance-store.ts` 里的纯函数（`buildTree`、`calcItemTotal`、汇率换算）是最适合先上 TDD 的部分。

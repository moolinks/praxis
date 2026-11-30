# praxis

把**一个主题、一段文字、或者几份文档**，变成一门结构化、可以随时打断追问的课。

只有一个输入框：你写一句话、粘一段材料、拖几个文件进来，剩下的交给系统判断。讲义不是一篇文章，而是 13 种**可交互的块**；代码不是截图，而是页面上就能改、能跑、能让 AI 直接改的编辑器。

![lesson](docs/lab.png)

## 它解决什么问题

让 AI 讲一节"像课"的课，难点不在生成，而在四件事：

1. **结构**：没有骨架，模型就会写成百科条目。praxis 把讲义定义成 13 种「块」，每种块承担一个固定角色。
2. **输入差异**：一句话、一坨粘贴的文本、两篇论文，可用信息完全不同。三种输入各走一套 Brief 提示词，最后归一到同一个 schema。
3. **多轮的落点**：聊天记录不可复习。多轮是**改块**——"换个讲法"重写你正看的那块，"再讲细一点"在它后面插入新块。
4. **动手的部分**：读代码不算会。代码要能在原地改、能跑、能被 AI 改。

## 快速开始

```bash
pnpm install
cp .env.example .env.local     # 填入 DEEPSEEK_API_KEY
pnpm dev                       # http://localhost:3100
```

要求：Node ≥ 22（用到内置 `node:sqlite`）、pnpm、Python 3（判题用）。

| 变量 | 作用 |
| --- | --- |
| `DEEPSEEK_API_KEY` | 必填，任何 OpenAI 兼容端点 |
| `DEEPSEEK_BASE_URL` | 换网关，默认 `https://api.deepseek.com` |
| `PRAXIS_MODEL` | 默认 `deepseek-flash` |
| `PYTHON_BIN` | 判题解释器，默认 `python` |

## 输入

一个输入框 + 附件，`lib/input/classify.ts` 按长度、段落、引用特征判断类型，并显示一个**可改**的提示：

| 输入 | 识别 | 提示词侧重 |
| --- | --- | --- |
| 主题 | 短句、无换行 | 靠先验搭骨架，不确定的标 `confidence: low`，禁止编造文献 |
| 原始材料 | 有标题/引用/多段落 | 忠于原文，抽 `quote` 锚点，标出矛盾处 |
| 文档 | 拖入 PDF/DOCX/MD（≤6 份） | 跨文档对齐，列出冲突及差异根源 |

**文本和文件同时存在时，你写的那句话会作为「额外要求」进入文档 Brief**，不会被丢掉——"重点比较这两篇的负采样策略"会真正改变课程结构。

## 讲义块

```
goal 目标 → analogy 类比 → problem 问题 → bruteforce 笨办法 → derive 推导
→ predict 先猜（遮住答案）→ template 模板 → code 代码（可编辑/可运行）
→ trace 手推（遮住最后一列）→ viz 图 → complexity 复杂度
→ pitfall 易错 → homework 作业（判题）
```

所有文字字段都经过同一个 `<Rich>` 组件渲染，所以 `$O(n)$` 在任何位置（标题、表格、手推表、易错点、作业题）都能出公式；写坏了也只是 KaTeX 报错，不会让整页崩掉。

## 代码：原地编辑，不等于覆盖讲义

讲义里的代码块默认就是 CodeMirror：

| 行为 | 说明 |
| --- | --- |
| 编辑 | 直接在块里改，行号/高亮/补全 |
| 保存 | 自动存到 `code_documents`，键是 `block:<blockId>` |
| 恢复 | 「恢复原文」丢掉你的改动，回到模型写的版本 |
| 运行 | 「▶ 运行」原地出结果，流式 stdout + 判题 |
| 展开 | 需要完整实验时进入右侧工作区 |

模型生成的讲义永远保存在 `lessons.blocks` 里，用户改动是另一张表——两者互不污染。

## 执行引擎

```ts
POST   /api/runs            → { id }
GET    /api/runs/:id        → 状态快照
GET    /api/runs/:id/events → SSE：out / err / end
DELETE /api/runs/:id        → 终止进程树
```

- **流式**：`python -u` + NDJSON，首个 `out` 事件约 120ms 到达。
- **真取消**：Windows 用 `taskkill /T /F`；POSIX 上子进程以 `detached` 启动、自成进程组，先 `SIGTERM` 再 `SIGKILL`——**不会误杀应用进程组**。
- **环境隔离**：只放行 20 个白名单变量，`DEEPSEEK_API_KEY` 读不到。
- **状态机**：`starting → running → completed / failed / timed_out / cancelled`，启动阶段点停止也会在 id 回来后立即取消。
- **上限**：并发 4、单次 30s、输出 120k 字符。

## AI 操作

| 位置 | 能力 |
| --- | --- |
| 导师（底部 dock） | 换讲法 / 再讲细一点 / 举例 / 考考我，SSE 流式，**可随时停止** |
| 代码工作区 | 问 / 改 / 加测试 / 修错，返回草稿 + 行级 Diff，**可随时停止** |
| 改动落地 | 默认只给草稿，接受才写进编辑器；拒绝不留痕 |

## 布局

- 工作区是右侧一栏，**可拖拽分隔线**调宽（380–760px），宽度记在 localStorage。
- 打开工作区时正文自动收窄重排，不会出现中间空白带；关闭后恢复。
- 字体走 Apple 系统栈（SF Pro / PingFang SC / SF Mono），Windows 自动回退。
- 笔记从固定侧栏改成抽屉：默认不占阅读宽度，需要时再打开。

## 结构

```
app/
├── page.tsx                    # 统一输入台
├── course/[id]/page.tsx        # 课程地图
├── course/[id]/[lessonId]/     # 讲义 + 导师 dock + 代码工作区
└── api/{course,lesson,chat,runs,code,notes,parse}
lib/
├── execution/{env,run-manager} # 白名单、进程树、事件流
├── ai/code-agent.ts            # 问/改/测试/修错
├── input/classify.ts           # 输入意图识别
├── diff.ts                     # LCS 行级 diff
├── prompts.ts                  # 三套 Brief + 讲义块协议 + 导师协议
├── sse.ts                      # 服务端推送 + 客户端读取
└── db.ts                       # node:sqlite，单文件 data/app.db
components/
├── workspace/{code-lab,code-editor}.tsx
├── blocks.tsx  code.tsx  viz.tsx  md.tsx
└── reader.tsx  composer.tsx
```

## 设计取舍

- **不做** TTS、视频、多智能体、PPT 导出、多用户权限。
- **SQLite 而不是 Postgres**：单人本地，备份就是复制一个文件。
- **AI 不静默改代码**：只出 Draft + Diff，人来点接受。
- **讲义是数据不是 HTML**：所以才能"改一块"、"遮住答案"、"公式统一渲染"。

## 已知限制

- 判题**没有网络隔离与内存上限**：本地单人可用，不能直接暴露公网。
- 运行事件只在内存里缓冲，进程重启后历史运行只剩最终结果（有 `end` 兜底，不会卡住）。
- 任务没有独立 Worker / 断点恢复。
- Block 结构目前只校验 `type`，没有完整 Zod schema。

## License

MIT

# praxis

把**一个主题、一段文字、或者几份文档**，变成一门结构化、可以随时打断追问的课。

输入框只有一个：你写一句话、粘一段材料、拖几个文件进来，剩下的交给系统判断。讲义不是一篇文章，而是 13 种**可交互的块**；代码不是截图，而是一个随时能召唤、能运行、能让 AI 直接改的工作区。

![lesson](docs/lab.png)

## 它解决什么问题

让 AI 讲一节"像课"的课，难点不在生成，而在四件事：

1. **结构**：没有骨架，模型就会写成百科条目。praxis 把讲义定义成 13 种「块」，每种块承担一个固定角色。
2. **输入差异**：一句话、一坨粘贴的文本、两篇论文，可用信息完全不同。三种输入各走一套 Brief 提示词，最后归一到同一个 schema。
3. **多轮的落点**：聊天记录不可复习。多轮是**改块**——"换个讲法"重写你正看的那块，"再讲细一点"在它后面插入新块。
4. **动手的部分**：读代码不算会。代码必须能改、能跑、能被 AI 就地修改。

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

## 三种输入，一套中间表示

| 输入 | 识别方式 | 提示词侧重 |
| --- | --- | --- |
| 主题 | 短句、无换行、无引用痕迹 | 靠先验搭骨架，不确定的标 `confidence: low`，禁止编造文献 |
| 原始材料 | 有标题/引用/多段落/长文本 | 忠于原文，抽 `quote` 锚点，标出矛盾处 |
| 文档 | 拖入 PDF/DOCX/MD（≤6 份） | 跨文档对齐，显式列出冲突及差异根源 |

输入框旁边只给一个**可改的提示**：「识别为：主题 / 原始材料 / 文档」。判断在 `lib/input/classify.ts`，规则可解释，永远可以手动覆盖。

实测两份说法相反的二分查找讲义，会指出「不是谁写错了，而是区间口径不同」，并放进课程的「材料冲突」。

## 讲义块

```
goal 目标 → analogy 类比 → problem 问题 → bruteforce 笨办法 → derive 推导
→ predict 先猜（遮住答案）→ template 模板 → code 代码（可运行/可进工作区）
→ trace 手推（遮住最后一列）→ viz 图 → complexity 复杂度
→ pitfall 易错 → homework 作业（判题）
```

## 执行引擎：可停止、可流式、不泄漏

这是这一版重做的重点，`lib/execution/`：

```ts
// 环境变量白名单：只放行 PATH / TEMP / LANG 等，应用密钥一律不可见
safePythonEnv(workdir)

// 一次运行是一个对象，不再是一个阻塞的 POST
POST   /api/runs            → { id }
GET    /api/runs/:id        → 状态快照
GET    /api/runs/:id/events → SSE：out / err / end
DELETE /api/runs/:id        → 终止进程树
```

- **流式输出**：`python -u` + NDJSON，首个 `out` 事件在 123ms 到达（实测）。
- **真取消**：Windows 用 `taskkill /T /F` 杀进程树，取消耗时约 0.7s，无残留进程。
- **环境隔离**：runner 只收到 20 个白名单变量，`DEEPSEEK_API_KEY` 读不到。
- **并发上限**：同时最多 4 个运行，避免死循环把机器拖垮。

## 代码工作区

`Ctrl/Cmd + Shift + J` 或顶栏「代码实验」打开，右侧滑出：

| 区域 | 能力 |
| --- | --- |
| 编辑器 | CodeMirror 6：语法高亮、行号、补全、历史撤销 |
| 运行 | 一键 / `Ctrl+Enter`，实时 stdout/stderr、判题用例、matplotlib 图 |
| 停止 | 运行中变为「■ 停止」，走真正的进程终止 |
| AI | 四种模式：**问 / 改 / 加测试 / 修错**，读取当前代码与最近报错 |
| 改动 | AI 只给**草稿 + Diff**，接受才落到编辑器，拒绝不留痕 |
| 保存 | 自动保存到 `scratch.py`，按课程/课时隔离，刷新可恢复 |

讲义里的每个代码块都有「在工作区打开」，带着上下文跳进去。

## 生成过程是真实的

课程创建和讲义生成都改成 SSE，阶段由服务端在真正完成时推送，前端不再用计时器假装进度：

```
POST /api/course      → phase: parse 12% → brief 55% → outline 86% → done
POST /api/lesson/:id  → phase: read 10% → draft 35% → validate 88% → done
```

任何一步都可以停止：浏览器断开 → `req.signal` 中断 → 模型请求随之中断。

## 结构

```
app/
├── page.tsx                    # 统一输入台（自动识别 + 附件 + 学习偏好）
├── course/[id]/page.tsx        # 课程地图：前置、概念、误区、材料冲突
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
├── workspace/code-lab.tsx      # 全局代码工作区
├── blocks.tsx  code.tsx  viz.tsx
└── reader.tsx  composer.tsx  md.tsx
```

数据库：`courses / lessons / notes / messages / code_runs / code_documents / code_versions / tasks`。

## 设计取舍

- **不做** TTS、视频、多智能体、PPT 导出、多用户权限。
- **SQLite 而不是 Postgres**：单人本地，备份就是复制一个文件。
- **AI 不静默改代码**：只出 Draft + Diff，人来点接受。
- **讲义是数据不是 HTML**：所以才能"改一块"、"遮住答案"、"把板书抽出来"。

## 已知限制

- 判题**没有网络隔离和内存上限**：本地单人可用，不能直接暴露到公网。
- 任务只在进程内 + 数据库记录状态，没有独立 Worker；重启后运行中的 `python_run` 会显示为中断。
- 移动端只做了适配，没有专门优化。

## License

MIT

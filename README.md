# praxis

把**一个主题、一段文字、或者几份文档**，变成一门结构化、可以随时打断追问的课。

只有一个输入框：你写一句话、粘一段材料、拖几个文件进来，剩下的交给系统判断。讲义不是一篇文章，而是 13 种**可交互的块**；代码不是截图，而是页面上就能改、能跑、能让 AI 直接改的编辑器。

![workspace](docs/home.png)

## v0.5：从「课程页」到「学习工作台」

导航、首页、作业、画像四件事一起做了，页面不再是一个课程阅读器加两个浮层。

| 路由 | 是什么 |
| --- | --- |
| `/` | Dashboard：新建学习 + 继续学习 + 需要完成 + 最近笔记 |
| `/library` | 课程库：每门课的生成进度、作业掌握数 |
| `/course/:id` | 课程地图 |
| `/course/:id/:lessonId` | 讲义 + 导师 + 代码工作区 |
| `/practice` | 作业中心：待完成 / 已提交 / 已掌握 |
| `/practice/:exerciseId` | 一道题：作答、AI 批改、追问、历史提交 |
| `/notes` | 跨课程笔记 |
| `/profile` | 学习画像与长期记忆 |

**作业不再是讲义里的装饰。** 打开一节课时，`homework` 块会被物化成 `exercises` 记录；每道题有自己的状态机：

![exercise](docs/exercise.png)

```
not_started → in_progress → submitted → mastered
```

提交后 AI 判分并给一个追问（不是简单对错），追问进入这道题自己的对话线程；每次提交都存 `exercise_attempts`，可以回看第 1 次错在哪。

**学习画像先做到「可看、可改、可删」。** 只有 `confirmed` 的记忆才会进提示词，其余是待确认状态；用户随时可以否定一条观察。

**渲染是一个体系，不是某个页面的事。** 讲义、作业题面、作业列表、导师消息、AI 判定都用同一个 Markdown/KaTeX 管线：`$...$` 一律渲染，围栏代码块走语法高亮，独立公式横向滚动而不撑破页面。

**视觉换成了浅色知识工作台**：侧边栏 + 文档式正文（820px 阅读宽度），代码编辑器保留深色作为「工作模式」，右上角可切深色主题。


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

### 事件会落库，断线能续传

每个事件都写进 `run_events(run_id, seq, type, payload)`，SSE 每帧带 `id: <seq>`：

```
GET /api/runs/:id/events                 # 从头重放，再挂上实时事件
GET /api/runs/:id/events?after=12        # 或带 Last-Event-ID 头，从 12 之后继续
```

- 刷新页面、网络抖动：自动从断点继续，不重复也不丢。
- 进程重启：启动时把遗留的 `running` 标成 `interrupted`，已结束的运行仍能回放历史输出。
- 并发保护：`busy_timeout` + 清理容错，多 worker 同时打开数据库不会互相锁死。

## 内容校验：不合格的块进不了页面

模型输出先过 Zod（`lib/schema.ts`）：

| 层 | 校验 | 失败时 |
| --- | --- | --- |
| 课程简报 | `BriefSchema`（必须有标题、至少一个概念） | 直接报错，不落库 |
| 讲义块 | 13 种块的 discriminated schema（`trace` 必须有 `rows`，`homework` 必须有 `items`…） | 只丢坏块，并**把它自己的错误回给模型**重写一次 |
| 导师 patch | 同一套 schema | 非法块被静默丢弃，讲义不会被写坏 |
| 数学 | KaTeX `throwOnError: false` | 显示原文，不崩页 |

修复请求只发一次，避免无限重试；修完仍然不合格就只保留通过的部分。

## AI 拿得到运行结果

`/api/code` 现在收结构化上下文，而不是一段 stderr：

```ts
{ stdout, stderr, exitCode, timedOut, cases: [{ name, pass, got, expect }] }
```

AI 因此能直接说「第 2 个用例期望 3 你给了 1，因为用了减法」，而不需要你再复制粘贴报错。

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

## 测试

```bash
pnpm test        # 21 个单元测试：diff / 输入识别 / 块 schema / 环境白名单
pnpm typecheck
pnpm build
```

测试刻意覆盖了三条容易回归的线：**学生代码读不到密钥**、**坏块不会进讲义**、**长文本不会被判成主题**。

## 已知限制

- 判题**没有网络隔离与内存上限**：本地单人可用，不能直接暴露公网。
- POSIX 的进程组终止逻辑已按 `detached` + `SIGTERM/SIGKILL` 实现，但只在 Windows 上实测过，Linux/macOS 需要再验一次。
- 没有独立 Worker / 断点恢复：生成任务中途重启会丢失，运行事件可以回放但不再继续。

## License

MIT

## v0.5.3 / v0.5.4：把"看起来有"变成"真的通"

这一段修的是回路，不是页面。

**作业**
- 讲义生成后立刻同步作业（过去要刷新一次才出现），并返回 `exerciseIds` 给前端；
- 作业按稳定槽位（`homework 块序号:题目序号`）物化，重写讲义复用原记录、保留提交历史，消失的题标记 `archived` 而不是变孤儿；
- 代码题在作业页拿到真正的 CodeMirror + 判题，`starter` 与 `tests` 进库；
- 答案草稿 900ms 自动保存，刷新可恢复；提交后页面状态即时更新，attempt 序号在事务里取 `MAX+1`；
- 判题时把真实运行结果（退出码、失败用例、stderr）作为证据交给模型，而不是让它猜。

**画像**
- `lib/ai/context.ts` 把 profile 与**已确认**记忆组装成提示词片段，注入课程 Brief、讲义生成、作业批改、作业对话；
- 关掉长期记忆后，记忆不再进入任何提示词。

**运行**
- 工作目录移出项目：学生代码读不到 `.env.local`（实测 FileNotFoundError）；
- stdout 每 50ms 合并；输出超过 20 万字符直接终止；
- 结束/取消之后到达的行一律丢弃——洪泛测试从 4109 条事件降到 11 条；
- 结束的运行 10 分钟后从内存移除。

**数据**
- 课程与课程节在一个事务里写入；
- 打开讲义会更新 `lesson_progress`，首页"继续学习"按最近访问排序，而不是按建课时间。

**配置**
- `pnpm-workspace.yaml` 的 `allowBuilds` 占位符修正为 `true`；
- `.npmrc` 去掉 BOM。

**课程库按分类归档。** 每门课有一个 `category`，课程库按分类分组渲染；点卡片上的分类名就能改名或移动到别的分类（空值即「未分类」，永远排在最后）。分类逻辑是纯函数 `groupByCategory`，有单元测试覆盖。

**打磨细节（v0.5.7）。** 课程库分组可折叠且记住状态；侧边栏在课程页仍高亮「课程库」；首页"继续学习"显示上次学到哪一节；「重写本课」先确认；笔记锚点落地不再贴边；统一 focus-visible、滚动条和 reduced-motion。

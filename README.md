# praxis

把**一个主题、一段文字、或者几份文档**，变成一门结构化、可以随时打断追问的课。

不是"AI 生成一篇长文"，而是先拆出*教学结构*，再按结构逐块讲：目标 → 类比 → 问题 → 暴力解 → 推导 → 先猜 → 模板 → 代码 → 手推 → 复杂度 → 易错 → 作业。

![lesson](docs/lesson.png)

## 它解决的问题

让 AI 讲一节"像课"的课，难点不在生成，而在三件事：

1. **结构**：没有骨架，模型就会写成 encyclopedia 条目。praxis 把讲义定义成 13 种「块」，每种块在页面上承担一个固定角色。
2. **输入差异**：一个主题、一坨粘贴的文本、两篇论文，可用信息完全不同。三种输入各自走一套 Brief 提取提示词，最后归一到同一个 schema。
3. **多轮的落点**：聊天记录不可复习。praxis 的多轮是**改块**——"换个讲法"会重写你正在看的那一块，"再讲细一点"会在它后面插入新块。

## 快速开始

```bash
pnpm install
cp .env.example .env.local     # 填入 DEEPSEEK_API_KEY
pnpm dev                       # http://localhost:3100
```

要求：Node ≥ 22（用到内置 `node:sqlite`）、pnpm、Python 3（判题用）。

可选：

| 变量 | 作用 |
| --- | --- |
| `DEEPSEEK_API_KEY` | 必填，任何 OpenAI 兼容端点 |
| `DEEPSEEK_BASE_URL` | 换网关，默认 `https://api.deepseek.com` |
| `PRAXIS_MODEL` | 默认 `deepseek-flash` |
| `PYTHON_BIN` | 判题解释器，默认 `python` |

## 三种输入

| 输入 | 提示词侧重 | 产物里的差别 |
| --- | --- | --- |
| 主题 | 靠先验搭骨架，不确定的概念标 `confidence: low`，不编造文献 | 前置知识 + 常见误区 |
| 长文本 | 忠于原文，抽取 `quote` 作为锚点，标记自相矛盾处 | `sources` 回链原文 |
| 文档（≤6 份） | 跨文档对齐，显式列出冲突及差异根源 | `conflicts` + 来源映射 |

实测两份说法相反的二分查找讲义，praxis 会指出「不是谁写错了，而是区间口径不同」，并把这条放进课程的「材料冲突」。

## 讲义块

```
goal 目标 → analogy 类比 → problem 问题 → bruteforce 笨办法 → derive 推导
→ predict 先猜（遮住答案）→ template 模板 → code 代码（可运行）
→ trace 手推（可遮住最后一列）→ viz 图 → complexity 复杂度
→ pitfall 易错 → homework 作业（判题）
```

`predict` 和 `trace` 是刻意做成"先自己推再揭晓"的：前者遮住答案，后者遮住状态表的最后一列。

## 代码判题

不装 Docker、不起第二个服务。`/api/run` 直接把代码交给 `scripts/runner.py`：

```
临时目录 + python -I -X utf8 + 干净的 env + 5s 墙钟超时
→ stdout / stderr / 退出码 / 每个用例的 pass·got·expect / matplotlib PNG
```

学生只写 `def solve(...)`（也支持 `class Solution` + `method`），测试用例以 JSON 传入，逐个断言。matplotlib 的图会自动作为 base64 回传，直接显示在页面里。

> 本地单人使用，没有做网络隔离和内存上限。别暴露到公网。

## 多轮：改块而不是聊天

选中任意一块 → 「问老师」：

| 动作 | 效果 |
| --- | --- |
| 换个讲法 | 重写当前块（`replace`） |
| 再讲细一点 | 在当前块后插入推导/代码块（`insert`） |
| 举个例子 | 插入同类小例子 |
| 考考我 | 插入变形题 |

服务端用 SSE 边生成边显示回答，结束时把结构化 patch 应用到课程并落库，前端整体替换 blocks。所有改动都在数据库里，刷新不丢。

## 结构

```
app/
├── page.tsx                    # 输入台（主题 / 文本 / 文档）
├── course/[id]/page.tsx        # 课程地图：前置、概念、误区、材料冲突
├── course/[id]/[lessonId]/     # 讲义阅读器 + 笔记栏 + 导师 dock
└── api/{course,lesson,chat,run,notes,parse}
lib/
├── prompts.ts                  # 三套 Brief 提示词 + 讲义块协议 + 导师协议
├── brief.ts / lesson.ts        # 调用 + 校验 + 兜底（缺 goal/homework 会自动补）
├── runner.ts / scripts/runner.py
└── db.ts                       # node:sqlite，单文件 data/app.db
components/
├── blocks.tsx  code.tsx  viz.tsx   # 13 种块 + 可运行代码 + 手绘 SVG 图
└── reader.tsx  composer.tsx  md.tsx
```

数据库就四张表：`courses` / `lessons` / `notes` / `messages`（外加 `runs` 存判题记录）。

## 设计取舍

- **不做** TTS、视频、多智能体、PPT 导出、多用户权限。这些会让项目变成另一个 OpenMAIC。
- **SQLite 而不是 Postgres**：单人本地，备份就是复制一个文件。
- **不用 shiki/mermaid**：一个 60 行的正则高亮 + 手写 SVG，换来零运行时依赖和统一的视觉。
- **讲义是数据不是 HTML**：所以才能"改一块"、"遮住答案"、"把板书抽出来"。

## License

MIT

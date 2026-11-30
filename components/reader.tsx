'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Block } from '@/lib/types';
import { BlockView } from './blocks';

interface Note {
  id: string;
  lessonId: string | null;
  kind: string;
  content: string;
  createdAt: number;
}

interface Props {
  lesson: {
    id: string;
    courseId: string;
    idx: number;
    title: string;
    objective: string;
    kind: string;
    status: string;
    blocks: Block[];
  };
  course: { id: string; title: string; brief: any };
  prev?: { id: string; title: string } | null;
  next?: { id: string; title: string } | null;
  total: number;
}

const STEPS = ['读懂材料', '拆出概念', '设计类比', '写推导', '配代码与手推', '出作业'];

export function LessonReader({ lesson, course, prev, next, total }: Props) {
  const [blocks, setBlocks] = useState<Block[]>(lesson.blocks ?? []);
  const [status, setStatus] = useState(lesson.status);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');

  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; text: string }[]>([]);
  const [streaming, setStreaming] = useState('');
  const [chatOpen, setChatOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);

  const [notes, setNotes] = useState<Note[]>([]);
  const [noteText, setNoteText] = useState('');
  const chatEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (status === 'pending') void generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    fetch(`/api/notes?courseId=${course.id}`)
      .then((r) => r.json())
      .then((d) => setNotes(d.notes ?? []))
      .catch(() => {});
  }, [course.id]);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  useEffect(() => {
    if (status !== 'generating') return;
    const t = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 2600);
    return () => clearInterval(t);
  }, [status]);

  async function generate(force = false) {
    setStatus('generating');
    setError('');
    try {
      const res = await fetch(`/api/lesson/${lesson.id}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ force }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? '生成失败');
      setBlocks(data.blocks);
      setStatus('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成失败');
      setStatus('error');
    }
  }

  async function send(action: string, question: string) {
    if (busy || !question.trim()) return;
    setBusy(true);
    setChatOpen(true);
    setInput('');
    setMessages((m) => [...m, { role: 'user', text: question }]);
    setStreaming('');

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          lessonId: lesson.id,
          blockIndex: activeIndex,
          action,
          question,
        }),
      });
      if (!res.body) throw new Error('无响应');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let reply = '';

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';
        for (const frame of frames) {
          const ev = /event:\s*(\w+)/.exec(frame)?.[1];
          const dataLine = /data:\s*(.*)/.exec(frame)?.[1];
          if (!ev || !dataLine) continue;
          const data = JSON.parse(dataLine);
          if (ev === 'delta') {
            reply += data.text;
            setStreaming(reply);
          } else if (ev === 'done') {
            setBlocks(data.blocks);
            setMessages((m) => [...m, { role: 'assistant', text: data.reply || reply }]);
            setStreaming('');
          } else if (ev === 'error') {
            setMessages((m) => [...m, { role: 'assistant', text: `出错了：${data.message}` }]);
            setStreaming('');
          }
        }
      }
    } catch (e) {
      setMessages((m) => [...m, { role: 'assistant', text: `出错了：${String(e)}` }]);
    } finally {
      setBusy(false);
    }
  }

  async function addNote() {
    const content = noteText.trim();
    if (!content) return;
    const res = await fetch('/api/notes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ courseId: course.id, lessonId: lesson.id, kind: 'mine', content }),
    });
    const data = await res.json();
    if (res.ok) {
      setNotes((n) => [
        ...n,
        { id: data.id, lessonId: lesson.id, kind: 'mine', content, createdAt: Date.now() },
      ]);
      setNoteText('');
    }
  }

  async function dropNote(id: string) {
    await fetch(`/api/notes?id=${id}`, { method: 'DELETE' });
    setNotes((n) => n.filter((x) => x.id !== id));
  }

  const board = useMemo(() => deriveBoard(blocks), [blocks]);
  const lessonNotes = notes.filter((n) => !n.lessonId || n.lessonId === lesson.id);

  return (
    <div className="reader">
      <header className="reader-top">
        <div className="crumbs">
          <Link href="/">praxis</Link>
          <span>/</span>
          <Link href={`/course/${course.id}`}>{course.title}</Link>
          <span>/</span>
          <span className="cur">L{lesson.idx + 1}</span>
        </div>
        <div className="top-right">
          <span className="dim">
            {lesson.idx + 1}/{total} · {kindLabel(lesson.kind)}
          </span>
          <button className="ghost" onClick={() => exportMarkdown(course.title, lesson, blocks)}>
            导出讲义
          </button>
          <button className="ghost" onClick={() => generate(true)} disabled={status === 'generating'}>
            重写本课
          </button>
        </div>
      </header>

      <div className="reader-grid">
        <aside className="toc">
          <p className="toc-kicker">本课目标</p>
          <p className="toc-obj">{lesson.objective}</p>
          <nav>
            {blocks.map((b, i) => (
              <a key={b.id} href={`#b${i}`} className={activeIndex === i ? 'on' : ''}>
                {labelOf(b.type)}
              </a>
            ))}
          </nav>
        </aside>

        <main className="stage">
          <h1 className="lesson-title">{lesson.title}</h1>

          {status === 'generating' ? (
            <div className="prep">
              <p className="prep-title">老师在备课…</p>
              <ol>
                {STEPS.map((s, i) => (
                  <li key={s} className={i <= step ? 'on' : ''}>
                    {i < step ? '✓' : i === step ? '◐' : '○'} {s}
                  </li>
                ))}
              </ol>
            </div>
          ) : null}

          {status === 'error' ? (
            <div className="prep">
              <p className="prep-title">备课失败</p>
              <p className="dim">{error}</p>
              <button className="run" onClick={() => generate(false)}>
                重试
              </button>
            </div>
          ) : null}

          {blocks.map((block, i) => (
            <div key={block.id} onFocusCapture={() => setActiveIndex(i)} onClick={() => setActiveIndex(i)}>
              <BlockView block={block} index={i} lessonId={lesson.id} onAsk={(idx) => {
                setActiveIndex(idx);
                setChatOpen(true);
              }} />
            </div>
          ))}

          <nav className="lesson-nav">
            {prev ? <Link href={`/course/${course.id}/${prev.id}`}>← {prev.title}</Link> : <span />}
            {next ? <Link href={`/course/${course.id}/${next.id}`}>{next.title} →</Link> : <span />}
          </nav>
        </main>

        <aside className="notes">
          <div className="notes-block">
            <p className="notes-kicker">板书</p>
            {board.length ? (
              <ul className="board">
                {board.map((line, i) => (
                  <li key={i} dangerouslySetInnerHTML={{ __html: line }} />
                ))}
              </ul>
            ) : (
              <p className="dim small">生成后会在这里汇总本课要点</p>
            )}
          </div>

          <div className="notes-block grow">
            <p className="notes-kicker">我的笔记</p>
            <div className="note-list">
              {lessonNotes.map((n) => (
                <div className="note" key={n.id}>
                  <p>{n.content}</p>
                  <button className="note-x" onClick={() => dropNote(n.id)} title="删除">
                    ×
                  </button>
                </div>
              ))}
              {!lessonNotes.length ? <p className="dim small">还没有笔记。边学边记，导出时会带上。</p> : null}
            </div>
            <textarea
              className="note-input"
              placeholder="记一句：刚才哪里卡住了？"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') void addNote();
              }}
              rows={3}
            />
            <button className="ghost tiny" onClick={addNote}>
              保存笔记 ⌘↵
            </button>
          </div>
        </aside>
      </div>

      <div className={`dock ${chatOpen ? 'open' : ''}`}>
        {chatOpen ? (
          <div className="dock-panel">
            <div className="dock-msgs">
              {messages.map((m, i) => (
                <div key={i} className={`msg ${m.role}`}>
                  <span className="msg-role">{m.role === 'user' ? '你' : '老师'}</span>
                  <p>{m.text}</p>
                </div>
              ))}
              {streaming ? (
                <div className="msg assistant">
                  <span className="msg-role">老师</span>
                  <p>
                    {streaming}
                    <span className="caret" />
                  </p>
                </div>
              ) : null}
              {!messages.length && !streaming ? (
                <p className="dim small">
                  随时打断。选中某一块再问，老师只改那一块 —— 换讲法、补例子、出变形题都行。
                </p>
              ) : null}
              <div ref={chatEnd} />
            </div>
            <div className="dock-actions">
              {[
                ['simplify', '换个讲法'],
                ['explain_more', '再讲细一点'],
                ['example', '举个例子'],
                ['challenge', '考考我'],
              ].map(([action, label]) => (
                <button
                  key={action}
                  className="chip"
                  disabled={busy}
                  onClick={() =>
                    send(
                      action,
                      activeIndex >= 0
                        ? `${label}：针对第 ${activeIndex + 1} 块（${labelOf(blocks[activeIndex]?.type)}）`
                        : `${label}：针对整节课`,
                    )
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="dock-input">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={activeIndex >= 0 ? `问关于「${labelOf(blocks[activeIndex]?.type)}」这一块…` : '问点什么…'}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void send('ask', input);
                  }
                }}
              />
              <button className="run" disabled={busy || !input.trim()} onClick={() => send('ask', input)}>
                {busy ? '…' : '发送'}
              </button>
            </div>
          </div>
        ) : null}
        <button className="dock-toggle" onClick={() => setChatOpen((o) => !o)}>
          {chatOpen ? '收起导师' : '⌘ 问老师'}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------- helpers -------------------------------- */

const LABELS: Record<string, string> = {
  goal: '目标',
  analogy: '类比',
  problem: '问题',
  bruteforce: '笨办法',
  derive: '推导',
  predict: '先猜',
  template: '模板',
  code: '代码',
  trace: '手推',
  viz: '图',
  complexity: '复杂度',
  pitfall: '易错',
  homework: '作业',
  note: '补充',
};

function labelOf(type?: string) {
  return (type && LABELS[type]) || type || '';
}

function kindLabel(kind: string) {
  return { concept: '概念课', algorithm: '算法课', problem: '题目课', paper: '论文课' }[kind] ?? kind;
}

/** Board = the things worth copying down: template answers and derivation titles. */
function deriveBoard(blocks: Block[]): string[] {
  const out: string[] = [];
  for (const b of blocks) {
    if (b.type === 'template') {
      for (const row of b.rows ?? []) out.push(`<b>${escapeHtml(row.q)}</b> → ${escapeHtml(row.a)}`);
    }
    if (b.type === 'derive') {
      for (const s of b.steps ?? []) out.push(`${escapeHtml(s.title)}：${escapeHtml(s.text ?? '')}`);
    }
    if (b.type === 'complexity' && b.text) out.push(`<code>${escapeHtml(b.text)}</code>`);
  }
  return out.slice(0, 12);
}

function escapeHtml(s: unknown) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function exportMarkdown(courseTitle: string, lesson: any, blocks: Block[]) {
  const lines: string[] = [`# ${lesson.title}`, '', `> ${lesson.objective}`, ''];
  for (const b of blocks) {
    switch (b.type) {
      case 'goal':
        lines.push(`**目标**：${b.text}`, '');
        break;
      case 'analogy':
        lines.push('## 类比', b.text ?? '', '');
        break;
      case 'problem':
        lines.push('## 问题', b.text ?? '', '');
        break;
      case 'bruteforce':
        lines.push('## 笨办法', b.text ?? '');
        if (b.code) lines.push('```python', b.code, '```');
        if (b.waste) lines.push(`> 浪费在：${b.waste}`);
        lines.push('');
        break;
      case 'derive':
        lines.push('## 推导');
        (b.steps ?? []).forEach((s: any, i: number) => {
          lines.push(`${i + 1}. **${s.title}** — ${s.text}`);
          if (s.why) lines.push(`   > 因为 ${s.why}`);
        });
        lines.push('');
        break;
      case 'predict':
        lines.push('## 先猜', b.prompt ?? '', '', `答案：${b.answer ?? ''}`, '');
        break;
      case 'template':
        lines.push(`## 模板：${b.title ?? ''}`, '');
        lines.push('| 问题 | 答案 |', '| --- | --- |');
        (b.rows ?? []).forEach((r: any) => lines.push(`| ${r.q} | ${r.a} |`));
        lines.push('');
        break;
      case 'code':
        lines.push('## 代码', '```python', b.source ?? '', '```', '');
        break;
      case 'trace':
        lines.push(`## 手推：${b.title ?? ''}`, '');
        lines.push(`| ${(b.columns ?? []).join(' | ')} |`);
        lines.push(`| ${(b.columns ?? []).map(() => '---').join(' | ')} |`);
        (b.rows ?? []).forEach((r: any[]) => lines.push(`| ${r.join(' | ')} |`));
        lines.push('');
        break;
      case 'complexity':
        lines.push('## 复杂度', b.text ?? '', '');
        break;
      case 'pitfall':
        lines.push('## 易错');
        (b.items ?? []).forEach((p: any) => lines.push(`- ✕ ${p.wrong} → ✓ ${p.right}（${p.why}）`));
        lines.push('');
        break;
      case 'homework':
        lines.push('## 作业');
        (b.items ?? []).forEach((h: any) => lines.push(`- [${h.kind}] ${h.prompt}`));
        lines.push('');
        break;
      default:
        break;
    }
  }
  const blob = new Blob([`<!-- ${courseTitle} -->\n`, lines.join('\n')], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${lesson.title}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

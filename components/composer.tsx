'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

type Tab = 'topic' | 'text' | 'docs';

const EXAMPLES = [
  '并查集到底是什么',
  '双指针为什么不会漏解',
  '注意力机制在算什么',
  '把这篇 Transformer 论文讲给我听',
];

const PHASES = ['读懂材料', '拆出概念', '生成大纲'];

export function Composer() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('topic');
  const [topic, setTopic] = useState('');
  const [text, setText] = useState('');
  const [docs, setDocs] = useState<{ title: string; text: string; chars: number }[]>([]);
  const [audience, setAudience] = useState('想真正理解原理的成年人');
  const [depth, setDepth] = useState<'intro' | 'working' | 'deep'>('intro');
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState(0);
  const [err, setErr] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const canSubmit =
    !busy && ((tab === 'topic' && topic.trim().length > 1) || (tab === 'text' && text.trim().length > 30) || (tab === 'docs' && docs.length > 0));

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setErr('');
    const form = new FormData();
    Array.from(files).forEach((f) => form.append('files', f));
    const res = await fetch('/api/parse', { method: 'POST', body: form });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error ?? '解析失败');
      return;
    }
    setDocs((d) => [...d, ...data.docs].slice(0, 6));
  }

  async function submit() {
    if (!canSubmit) return;
    setBusy(true);
    setErr('');
    setPhase(0);
    const timer = setInterval(() => setPhase((p) => Math.min(p + 1, PHASES.length - 1)), 4500);
    try {
      const res = await fetch('/api/course', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          kind: tab,
          topic: tab === 'topic' ? topic : undefined,
          text: tab === 'text' ? text : undefined,
          docs: tab === 'docs' ? docs.map((d) => ({ title: d.title, text: d.text })) : undefined,
          audience,
          depth,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? '创建失败');
      router.push(`/course/${data.id}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '创建失败');
      setBusy(false);
    } finally {
      clearInterval(timer);
    }
  }

  return (
    <section>
      <div className="tabs">
        {(
          [
            ['topic', '一个主题'],
            ['text', '一段文字'],
            ['docs', '上传文档'],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button key={key} className={`tab ${tab === key ? 'on' : ''}`} onClick={() => setTab(key)} disabled={busy}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'topic' ? (
        <input
          className="field"
          placeholder="想学什么？例如：并查集为什么能做路径压缩"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          disabled={busy}
        />
      ) : null}

      {tab === 'text' ? (
        <textarea
          className="field"
          rows={9}
          placeholder="把讲义、笔记、论文摘要、博客正文粘进来（至少 30 字）…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={busy}
        />
      ) : null}

      {tab === 'docs' ? (
        <div
          className={`drop ${dragging ? 'on' : ''}`}
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void upload(e.dataTransfer.files);
          }}
        >
          <p style={{ margin: 0 }}>{docs.length ? `已解析 ${docs.length} 份，可继续添加` : '拖入 PDF / DOCX / TXT / MD，或点击选择'}</p>
          <p className="dim small" style={{ margin: '6px 0 0' }}>
            最多 6 份；多份会做跨文档对齐和冲突检测
          </p>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".pdf,.docx,.doc,.txt,.md,.markdown"
            hidden
            onChange={(e) => void upload(e.target.files)}
          />
        </div>
      ) : null}

      {docs.length ? (
        <div className="docs">
          {docs.map((d, i) => (
            <span className="doc" key={i}>
              {d.title}
              <span className="dim">{Math.round(d.chars / 1000)}k</span>
              <button className="ghost tiny" onClick={() => setDocs((x) => x.filter((_, j) => j !== i))}>
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}

      <div className="row">
        <select className="field" value={audience} onChange={(e) => setAudience(e.target.value)} disabled={busy}>
          <option>完全零基础，不要默认我懂任何前置</option>
          <option>想真正理解原理的成年人</option>
          <option>会写代码但没有系统学过这个主题</option>
          <option>要做研究，需要推导级细节</option>
        </select>
        <select className="field" value={depth} onChange={(e) => setDepth(e.target.value as any)} disabled={busy}>
          <option value="intro">零基础</option>
          <option value="working">有基础</option>
          <option value="deep">想深入</option>
        </select>
        <button className="run" onClick={submit} disabled={!canSubmit}>
          {busy ? '备课中…' : '开始'}
        </button>
      </div>

      {busy ? (
        <ol className="prep" style={{ marginTop: 20, listStyle: 'none', padding: 12 }}>
          {PHASES.map((p, i) => (
            <li key={p} className={i <= phase ? 'on' : ''} style={{ color: i <= phase ? 'var(--ink)' : 'var(--dim)', fontSize: 13 }}>
              {i < phase ? '✓' : i === phase ? '◐' : '○'} {p}
            </li>
          ))}
        </ol>
      ) : null}

      {err ? <p className="err">{err}</p> : null}

      {!busy ? (
        <div className="examples">
          {EXAMPLES.map((e) => (
            <button
              key={e}
              className="example"
              onClick={() => {
                setTab('topic');
                setTopic(e);
              }}
            >
              {e}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

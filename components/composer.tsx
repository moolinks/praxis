'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import { classifyInput, INTENT_LABEL, type IntentKind } from '@/lib/input/classify';
import { paths } from '@/lib/links';
import { readSse } from '@/lib/sse';

const EXAMPLES = [
  '并查集到底在解决什么问题',
  '双指针为什么不会漏解',
  '把注意力机制讲清楚',
  '这两篇论文的方法有什么冲突',
];

const DEPTHS: [string, string][] = [
  ['intro', '零基础'],
  ['working', '有基础'],
  ['deep', '想深入'],
];

export function Composer() {
  const router = useRouter();
  const [text, setText] = useState('');
  const [files, setFiles] = useState<{ title: string; text: string; chars: number }[]>([]);
  const [override, setOverride] = useState<IntentKind | null>(null);
  const [audience, setAudience] = useState('想真正理解原理的成年人');
  const [depth, setDepth] = useState('intro');
  const [showPrefs, setShowPrefs] = useState(false);
  const [busy, setBusy] = useState(false);
  const [phaseText, setPhaseText] = useState('');
  const [progress, setProgress] = useState(0);
  const [err, setErr] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const detected = useMemo(
    () => classifyInput({ text, fileCount: files.length }),
    [text, files.length],
  );
  const kind = override ?? detected.kind;
  const canSubmit =
    !busy &&
    ((kind === 'docs' && files.length > 0) ||
      (kind !== 'docs' && text.trim().length > 1));

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setErr('');
    const form = new FormData();
    Array.from(list).forEach((f) => form.append('files', f));
    const res = await fetch('/api/parse', { method: 'POST', body: form });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error ?? '解析失败');
      return;
    }
    setFiles((f) => [...f, ...data.docs].slice(0, 6));
    setOverride(null);
  }

  async function submit() {
    if (!canSubmit) return;
    setBusy(true);
    setErr('');
    setPhaseText('读懂材料');
    setProgress(4);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch('/api/course', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          kind,
          // The learner's own words always travel with the request, even when
          // documents are attached: "重点比较这两篇的负采样" must not be lost.
          instruction: text.trim(),
          topic: kind === 'topic' ? text : undefined,
          text: kind === 'text' ? text : undefined,
          docs: kind === 'docs' ? files.map((f) => ({ title: f.title, text: f.text })) : undefined,
          audience,
          depth,
        }),
      });

      if (!res.ok || !res.body) throw new Error(`创建失败（${res.status}）`);

      let courseId: string | null = null;
      await readSse(res, (event, data) => {
        if (event === 'phase') {
          if (data.label) setPhaseText(data.label);
          if (typeof data.progress === 'number') setProgress(data.progress);
        } else if (event === 'done') {
          courseId = data.id;
        } else if (event === 'error') {
          setErr(data.message);
        }
      });

      if (courseId) {
        // Server components (dashboard, sidebar) are cached per route; refresh
        // before navigating so the new course is visible immediately.
        router.refresh();
        router.push(paths.course(courseId));
      }
      else throw new Error('没有拿到课程 ID');
    } catch (e) {
      if ((e as any)?.name === 'AbortError') setErr('已停止');
      else setErr(e instanceof Error ? e.message : '创建失败');
      setBusy(false);
    } finally {
      abortRef.current = null;
    }
  }

  return (
    <section>
      <div
        className={`intake ${dragging ? 'on' : ''}`}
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
        <textarea
          className="intake-input"
          rows={5}
          placeholder="想弄懂什么？输入一个问题、粘贴一段材料，或者直接拖入 PDF / Word / Markdown…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') submit();
          }}
          disabled={busy}
        />

        {files.length ? (
          <div className="docs">
            {files.map((f, i) => (
              <span className="doc" key={i}>
                {f.title}
                <span className="dim">{Math.round(f.chars / 1000)}k</span>
                <button
                  className="ghost tiny"
                  onClick={() => setFiles((x) => x.filter((_, j) => j !== i))}
                  disabled={busy}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <div className="intake-bar">
          <button className="attach" onClick={() => fileRef.current?.click()} disabled={busy}>
            📎 附件
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            hidden
            accept=".pdf,.docx,.doc,.txt,.md,.markdown"
            onChange={(e) => void upload(e.target.files)}
          />

          {detected.confidence > 0.45 || files.length ? (
            <span className="intent" title={detected.reason}>
              识别为
              <select
                value={kind}
                onChange={(e) => setOverride(e.target.value as IntentKind)}
                disabled={busy}
                className="intent-select"
              >
                {(['topic', 'text', 'docs'] as IntentKind[]).map((k) => (
                  <option key={k} value={k}>
                    {INTENT_LABEL[k]}
                  </option>
                ))}
              </select>
            </span>
          ) : null}

          <button className="prefs-toggle" onClick={() => setShowPrefs((s) => !s)} disabled={busy}>
            学习偏好
          </button>

          <button className="run" onClick={submit} disabled={!canSubmit}>
            {busy ? '备课中…' : '开始 ↗'}
          </button>
        </div>

        {showPrefs ? (
          <div className="prefs">
            <label>
              受众
              <select className="field" value={audience} onChange={(e) => setAudience(e.target.value)}>
                <option>完全零基础，不要默认我懂任何前置</option>
                <option>想真正理解原理的成年人</option>
                <option>会写代码但没有系统学过这个主题</option>
                <option>要做研究，需要推导级细节</option>
              </select>
            </label>
            <label>
              深度
              <select className="field" value={depth} onChange={(e) => setDepth(e.target.value)}>
                {DEPTHS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : null}
      </div>

      {busy ? (
        <div className="prep" style={{ marginTop: 18 }}>
          <div className="prep-row">
            <span>{phaseText || '备课中…'}</span>
            <span className="dim small">{progress}%</span>
            <button className="ghost tiny" onClick={() => abortRef.current?.abort()}>
              停止
            </button>
          </div>
          <div className="progress">
            <div style={{ width: `${Math.max(progress, 4)}%` }} />
          </div>
        </div>
      ) : null}

      {err ? <p className="err">{err}</p> : null}

      {!busy ? (
        <div className="examples">
          {EXAMPLES.map((e) => (
            <button key={e} className="example" onClick={() => setText(e)}>
              {e}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

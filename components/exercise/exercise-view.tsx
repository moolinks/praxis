'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Md } from '@/components/md';
import type { Attempt, Exercise } from '@/lib/exercises';

interface Message {
  role: string;
  content: string;
}

interface Props {
  exercise: Exercise;
  attempts: Attempt[];
  messages: Message[];
}

const TYPE_LABEL: Record<string, string> = {
  why: '理解题',
  trace: '手推题',
  variant: '变形题',
  code: '编程题',
  math: '推导题',
};

const VERDICT: Record<string, { label: string; cls: string }> = {
  correct: { label: '答对了', cls: 'ok' },
  partial: { label: '部分正确', cls: 'warn' },
  incorrect: { label: '还不对', cls: 'bad' },
};

export function ExerciseView({ exercise, attempts: initialAttempts, messages: initialMessages }: Props) {
  const [attempts, setAttempts] = useState(initialAttempts);
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState('');
  const [error, setError] = useState('');
  const [showHistory, setShowHistory] = useState(false);

  const last = attempts.at(-1);

  async function submit() {
    if (!answer.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/exercises/${exercise.id}/attempts`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ answer }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? '提交失败');
      setAttempts((a) => [
        ...a,
        {
          id: data.attempt.id,
          answer,
          verdict: data.attempt.verdict,
          score: data.attempt.score,
          feedback: data.attempt.feedback,
          attemptNo: data.attempt.attemptNo,
          createdAt: Date.now(),
        },
      ]);
      if (data.attempt.question) {
        setMessages((m) => [...m, { role: 'assistant', content: data.attempt.question }]);
      }
      setAnswer('');
    } catch (e) {
      setError(e instanceof Error ? e.message : '提交失败');
    } finally {
      setBusy(false);
    }
  }

  async function ask(text?: string) {
    const content = (text ?? question).trim();
    if (!content || asking) return;
    setAsking(true);
    setMessages((m) => [...m, { role: 'user', content }]);
    setQuestion('');
    try {
      const res = await fetch(`/api/exercises/${exercise.id}/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? '导师调用失败');
      setMessages((m) => [...m, { role: 'assistant', content: data.reply }]);
    } catch (e) {
      setMessages((m) => [...m, { role: 'assistant', content: `出错了：${String(e)}` }]);
    } finally {
      setAsking(false);
    }
  }

  return (
    <div className="exercise">
      <header className="exercise-head">
        <div className="crumbs">
          <Link href="/practice">作业</Link>
          <span>/</span>
          <span>{exercise.lessonTitle}</span>
        </div>
        <span className={`status-pill ${exercise.status}`}>{statusLabel(exercise.status)}</span>
      </header>

      <h1 className="exercise-prompt">
        <Md>{exercise.prompt}</Md>
      </h1>
      <p className="exercise-meta">
        {exercise.courseTitle} · {exercise.lessonTitle} · {TYPE_LABEL[exercise.type] ?? exercise.type}
      </p>

      {last ? (
        <div className={`verdict ${VERDICT[last.verdict ?? 'partial']?.cls ?? 'warn'}`}>
          <div className="verdict-head">
            <strong>{VERDICT[last.verdict ?? 'partial']?.label ?? last.verdict}</strong>
            {typeof last.score === 'number' ? <span className="verdict-score">{last.score} 分</span> : null}
            <span className="dim small">第 {last.attemptNo} 次提交</span>
          </div>
          <div className="verdict-body">
            <Md>{last.feedback ?? ''}</Md>
          </div>
        </div>
      ) : null}

      <div className="answer-box">
        <label className="field-label">你的回答</label>
        <textarea
          className="answer-input"
          rows={7}
          placeholder="写出你的推导、答案和理由……支持 Markdown 与 $公式$"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') void submit();
          }}
        />
        <div className="answer-actions">
          <span className="dim small">Ctrl+Enter 提交</span>
          <button className="primary" onClick={submit} disabled={busy || !answer.trim()}>
            {busy ? '批改中…' : '提交答案'}
          </button>
        </div>
        {error ? <p className="err">{error}</p> : null}
      </div>

      {attempts.length > 1 ? (
        <div className="history">
          <button className="link-btn" onClick={() => setShowHistory((s) => !s)}>
            {showHistory ? '收起' : `查看全部 ${attempts.length} 次作答`}
          </button>
          {showHistory ? (
            <ol className="history-list">
              {attempts.map((a) => (
                <li key={a.id}>
                  <span className={`verdict-dot ${VERDICT[a.verdict ?? 'partial']?.cls ?? 'warn'}`} />
                  <span className="dim small">第 {a.attemptNo} 次 · {a.score ?? '—'} 分</span>
                  <p>{a.answer.slice(0, 160)}</p>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      ) : null}

      <section className="thread">
        <div className="section-head">
          <h2>和导师讨论这道题</h2>
        </div>

        <div className="thread-list">
          {messages.length ? (
            messages.map((m, i) => (
              <div key={i} className={`thread-msg ${m.role}`}>
                <span className="thread-role">{m.role === 'user' ? '你' : '导师'}</span>
                <div className="thread-text">
                  <Md>{m.content}</Md>
                </div>
              </div>
            ))
          ) : (
            <p className="dim small">还没有讨论。卡住时先要个提示，别直接要答案。</p>
          )}
        </div>

        <div className="thread-actions">
          {[
            ['给我一个提示', '我卡住了，给一个提示，不要给答案。'],
            ['换个思路', '我想换个思路，这道题还有别的切入点吗？'],
            ['我想重新作答', '我想重新作答，刚才哪里理解错了？'],
          ].map(([label, text]) => (
            <button key={label} className="chip" onClick={() => ask(text)} disabled={asking}>
              {label}
            </button>
          ))}
        </div>

        <div className="thread-input">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="继续问导师……"
            onKeyDown={(e) => {
              if (e.key === 'Enter') void ask();
            }}
          />
          <button className="primary" onClick={() => ask()} disabled={asking || !question.trim()}>
            {asking ? '…' : '发送'}
          </button>
        </div>
      </section>
    </div>
  );
}

function statusLabel(status: string) {
  return (
    { not_started: '未开始', in_progress: '进行中', submitted: '已提交', mastered: '已掌握' }[status] ??
    status
  );
}

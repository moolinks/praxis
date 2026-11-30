'use client';

import { useEffect, useState } from 'react';

interface Profile {
  background: string;
  goals: string;
  style: string;
  depth: string;
  language: string;
  memoryEnabled: boolean;
}

interface Memory {
  id: string;
  category: string;
  topic: string;
  observation: string;
  confidence: number;
  status: string;
}

const STATUS_LABEL: Record<string, string> = {
  pending: '待确认',
  confirmed: '已确认',
  rejected: '已忽略',
  paused: '已暂停',
};

export function ProfileEditor() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [draft, setDraft] = useState({ category: 'knowledge_gap', topic: '', observation: '' });
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    fetch('/api/profile')
      .then((r) => r.json())
      .then((d) => {
        setProfile(d.profile);
        setMemories(d.memories ?? []);
      })
      .catch(() => {});
  }, []);

  async function save() {
    if (!profile) return;
    setSaving(true);
    const res = await fetch('/api/profile', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(profile),
    });
    const data = await res.json();
    setProfile(data.profile);
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 1600);
  }

  async function setStatus(id: string, status: string) {
    await fetch('/api/profile/memories', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id, status }),
    });
    setMemories((m) => m.map((x) => (x.id === id ? { ...x, status } : x)));
  }

  async function remove(id: string) {
    await fetch(`/api/profile/memories?id=${id}`, { method: 'DELETE' });
    setMemories((m) => m.filter((x) => x.id !== id));
  }

  async function add() {
    if (!draft.observation.trim()) return;
    setAdding(true);
    const res = await fetch('/api/profile/memories', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...draft, confidence: 0.9 }),
    });
    const data = await res.json();
    setAdding(false);
    if (data.id) {
      setMemories((m) => [
        {
          id: data.id,
          category: draft.category,
          topic: draft.topic,
          observation: draft.observation,
          confidence: 0.9,
          status: 'pending',
        },
        ...m,
      ]);
      setDraft({ category: 'knowledge_gap', topic: '', observation: '' });
    }
  }

  if (!profile) return <p className="dim">加载中…</p>;

  return (
    <div className="profile">
      <section className="profile-block">
        <div className="section-head">
          <h2>基本信息</h2>
          {saved ? <span className="dim small">已保存</span> : null}
        </div>

        <label className="field-row">
          <span>专业 / 背景</span>
          <textarea
            rows={2}
            value={profile.background}
            placeholder="例如：计算机本科，做过一点后端"
            onChange={(e) => setProfile({ ...profile, background: e.target.value })}
          />
        </label>

        <label className="field-row">
          <span>当前目标</span>
          <textarea
            rows={2}
            value={profile.goals}
            placeholder="例如：三个月内能吃透推荐系统召回与排序"
            onChange={(e) => setProfile({ ...profile, goals: e.target.value })}
          />
        </label>

        <div className="field-grid">
          <label className="field-row">
            <span>教学方式</span>
            <select value={profile.style} onChange={(e) => setProfile({ ...profile, style: e.target.value })}>
              <option>例子 → 原理 → 推导 → 代码</option>
              <option>原理 → 例子 → 代码</option>
              <option>代码 → 反推原理</option>
            </select>
          </label>

          <label className="field-row">
            <span>解释深度</span>
            <select value={profile.depth} onChange={(e) => setProfile({ ...profile, depth: e.target.value })}>
              <option>直觉级</option>
              <option>原理级</option>
              <option>推导级</option>
            </select>
          </label>

          <label className="field-row">
            <span>代码语言</span>
            <select value={profile.language} onChange={(e) => setProfile({ ...profile, language: e.target.value })}>
              <option>Python</option>
              <option>TypeScript</option>
              <option>C++</option>
            </select>
          </label>
        </div>

        <div className="answer-actions">
          <label className="switch">
            <input
              type="checkbox"
              checked={profile.memoryEnabled}
              onChange={(e) => setProfile({ ...profile, memoryEnabled: e.target.checked })}
            />
            <span>允许长期记忆</span>
          </label>
          <button className="primary" onClick={save} disabled={saving}>
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </section>

      <section className="profile-block">
        <div className="section-head">
          <h2>记忆</h2>
          <span className="dim small">只有「已确认」的条目会被带进提示词</span>
        </div>

        {!memories.length ? (
          <p className="dim small">还没有记忆。学完一节课、做错几道题之后，再把它记下来。</p>
        ) : (
          <ul className="memory-list">
            {memories.map((m) => (
              <li key={m.id} className={`memory ${m.status}`}>
                <div className="memory-head">
                  <span className="memory-topic">{m.topic || m.category}</span>
                  <span className={`status-pill ${m.status}`}>{STATUS_LABEL[m.status] ?? m.status}</span>
                  <span className="dim small">置信 {Math.round(m.confidence * 100)}%</span>
                </div>
                <p>{m.observation}</p>
                <div className="memory-actions">
                  {m.status !== 'confirmed' ? (
                    <button className="link-btn" onClick={() => setStatus(m.id, 'confirmed')}>
                      确认
                    </button>
                  ) : null}
                  {m.status !== 'rejected' ? (
                    <button className="link-btn" onClick={() => setStatus(m.id, 'rejected')}>
                      不准确
                    </button>
                  ) : null}
                  <button className="link-btn danger" onClick={() => remove(m.id)}>
                    删除
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="memory-add">
          <input
            value={draft.topic}
            placeholder="主题，例如：循环边界"
            onChange={(e) => setDraft({ ...draft, topic: e.target.value })}
          />
          <textarea
            rows={2}
            value={draft.observation}
            placeholder="观察，例如：连续三次在 range 右边界上出错"
            onChange={(e) => setDraft({ ...draft, observation: e.target.value })}
          />
          <button className="primary" onClick={add} disabled={adding || !draft.observation.trim()}>
            记下来
          </button>
        </div>
      </section>
    </div>
  );
}

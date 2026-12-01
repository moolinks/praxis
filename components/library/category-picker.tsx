'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

interface Props {
  courseId: string;
  category: string;
  suggestions: string[];
}

/**
 * The category chip on a library card. Click to rename or move the course to
 * another folder; an empty value means "未分类".
 */
export function CategoryPicker({ courseId, category, suggestions }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(category);
  const [saving, setSaving] = useState(false);

  async function save(next: string) {
    setSaving(true);
    await fetch(`/api/course/${courseId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ category: next.trim() }),
    }).catch(() => {});
    setSaving(false);
    setEditing(false);
    router.refresh();
  }

  if (!editing) {
    return (
      <button
        className={`cat-chip ${category ? '' : 'empty'}`}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setValue(category);
          setEditing(true);
        }}
        title="修改分类"
      >
        {category || '未分类'}
      </button>
    );
  }

  return (
    <span className="cat-edit" onClick={(e) => e.preventDefault()}>
      <input
        autoFocus
        value={value}
        list={`cats-${courseId}`}
        placeholder="分类名"
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void save(value);
          if (e.key === 'Escape') setEditing(false);
        }}
      />
      <datalist id={`cats-${courseId}`}>
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <button className="ghost tiny" onClick={() => void save(value)} disabled={saving}>
        {saving ? '…' : '保存'}
      </button>
      <button className="ghost tiny" onClick={() => setEditing(false)}>
        取消
      </button>
    </span>
  );
}

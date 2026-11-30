'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ThemeToggle } from '@/components/theme-toggle';

interface Props {
  counts: { todo: number; notes: number; courses: number };
  recent: { id: string; title: string; ready: number; total: number }[];
  audience: string;
}

const NAV = [
  { href: '/', label: '首页' },
  { href: '/library', label: '课程库' },
  { href: '/practice', label: '作业与练习', badge: 'todo' as const },
  { href: '/notes', label: '笔记' },
  { href: '/profile', label: '学习画像' },
];

export function Sidebar({ counts, recent, audience }: Props) {
  const path = usePathname() || '/';

  const isActive = (href: string) =>
    href === '/' ? path === '/' : path === href || path.startsWith(href + '/');

  return (
    <aside className="sidebar">
      <Link href="/" className="brand-row">
        <span className="brand-mark">p</span>
        <span className="brand-text">
          praxis
          <em>personal workspace</em>
        </span>
      </Link>

      <nav className="nav">
        {NAV.map((item) => (
          <Link key={item.href} href={item.href} className={`nav-item ${isActive(item.href) ? 'on' : ''}`}>
            <span>{item.label}</span>
            {item.badge === 'todo' && counts.todo > 0 ? (
              <span className="nav-badge">{counts.todo}</span>
            ) : null}
          </Link>
        ))}
      </nav>

      <div className="side-section">
        <p className="side-kicker">最近</p>
        {recent.length ? (
          recent.map((c) => (
            <Link key={c.id} href={`/course/${c.id}`} className="side-course">
              <span className="side-course-title">{c.title}</span>
              <span className="side-course-meta">
                {c.ready}/{c.total} 节
              </span>
            </Link>
          ))
        ) : (
          <p className="side-empty">还没有课程</p>
        )}
      </div>

      <div className="side-foot">
        <span className="side-audience" title="学习偏好来自画像">
          {audience || '未设置画像'}
        </span>
        <ThemeToggle />
      </div>
    </aside>
  );
}

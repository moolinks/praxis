'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ThemeToggle } from '@/components/theme-toggle';
import { paths } from '@/lib/links';
import type { SidebarData } from '@/lib/sidebar';

interface Props {
  initial: SidebarData;
}

const NAV = [
  { href: paths.home(), label: '首页' },
  { href: paths.library(), label: '课程库' },
  { href: paths.practice(), label: '作业与练习', badge: 'todo' as const },
  { href: paths.notes(), label: '笔记' },
  { href: paths.profile(), label: '学习画像' },
];

export function Sidebar({ initial }: Props) {
  const path = usePathname() || '/';
  const [data, setData] = useState<SidebarData>(initial);

  // A layout is cached across soft navigations, so the sidebar refreshes itself
  // or a course created a second ago would only appear after a full reload.
  useEffect(() => {
    let alive = true;
    fetch('/api/sidebar')
      .then((r) => (r.ok ? r.json() : null))
      .then((next: SidebarData | null) => {
        if (alive && next?.counts) setData(next);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [path]);

  const isActive = (href: string) => {
    if (href === '/') return path === '/';
    // A course page belongs to the library, not to no section at all.
    if (href === '/library') return path.startsWith('/library') || path.startsWith('/course');
    return path === href || path.startsWith(href + '/');
  };

  return (
    <aside className="sidebar">
      <Link href={paths.home()} className="brand-row">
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
            {item.badge === 'todo' && data.counts.todo > 0 ? (
              <span className="nav-badge">{data.counts.todo}</span>
            ) : null}
          </Link>
        ))}
      </nav>

      <div className="side-section">
        <p className="side-kicker">最近</p>
        {data.recent.length ? (
          data.recent.map((c) => (
            <Link key={c.id} href={paths.course(c.id)} className="side-course">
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
          {data.audience || '未设置画像'}
        </span>
        <ThemeToggle />
      </div>
    </aside>
  );
}

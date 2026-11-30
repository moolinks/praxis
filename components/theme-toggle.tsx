'use client';

import { useEffect, useState } from 'react';

type Theme = 'light' | 'dark';

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>('light');

  useEffect(() => {
    const saved = (localStorage.getItem('praxis:theme') as Theme | null) ?? 'light';
    setTheme(saved);
    document.documentElement.dataset.theme = saved;
  }, []);

  function toggle() {
    const next: Theme = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    localStorage.setItem('praxis:theme', next);
  }

  return (
    <button className="theme-toggle" onClick={toggle} title="切换主题">
      {theme === 'light' ? '◐ 深色' : '◑ 浅色'}
    </button>
  );
}

'use client';

import { useEffect, useState } from 'react';

interface Props {
  name: string;
  count: number;
  children: React.ReactNode;
}

/**
 * One folder in the library. Collapsed state is per category and survives
 * reloads, so a learner who keeps 未分类 folded stays that way.
 */
export function CourseGroup({ name, count, children }: Props) {
  const [open, setOpen] = useState(true);

  useEffect(() => {
    const saved = localStorage.getItem(`praxis:group:${name}`);
    if (saved === '0') setOpen(false);
  }, [name]);

  function toggle() {
    setOpen((current) => {
      localStorage.setItem(`praxis:group:${name}`, current ? '0' : '1');
      return !current;
    });
  }

  return (
    <section className="library-group">
      <div className="section-head">
        <h2>
          <button className="group-toggle" onClick={toggle} aria-expanded={open}>
            <span className={`chev ${open ? 'open' : ''}`}>▸</span>
            {name}
            <span className="group-count">{count}</span>
          </button>
        </h2>
      </div>
      {open ? <div className="library-grid">{children}</div> : null}
    </section>
  );
}

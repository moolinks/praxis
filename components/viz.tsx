'use client';

import type { VizSpec } from '@/lib/types';

const INK = 'var(--ink)';
const MUTED = 'var(--muted)';
const ACCENT = 'var(--accent)';
const GRID = 'var(--border)';

function colorFor(v: number, min: number, max: number) {
  const t = max === min ? 0.5 : (v - min) / (max - min);
  return 0.08 + t * 0.72;
}

/** Hand-rolled SVG so the bundle stays tiny and the look stays consistent. */
export function Viz({ spec }: { spec: VizSpec }) {
  if (!spec) return null;
  return (
    <figure className="viz">
      {spec.title ? <figcaption>{spec.title}</figcaption> : null}
      {spec.kind === 'matrix' && <Matrix data={spec.data} />}
      {spec.kind === 'bars' && <Bars data={spec.data} />}
      {spec.kind === 'line' && <Line data={spec.data} />}
      {spec.kind === 'graph' && <Graph data={spec.data} />}
      {spec.kind === 'steps' && <Steps data={spec.data} />}
    </figure>
  );
}

function Matrix({ data }: { data: any }) {
  const rows: string[] = data?.rows ?? [];
  const cols: string[] = data?.cols ?? [];
  const values: number[][] = data?.values ?? [];
  const flat = values.flat().map(Number).filter((n) => !Number.isNaN(n));
  const min = Math.min(...flat, 0);
  const max = Math.max(...flat, 1);
  const cell = 46;
  const left = 70;
  const top = 28;

  return (
    <svg width={left + cols.length * cell + 8} height={top + rows.length * cell + 8} role="img">
      {cols.map((c, j) => (
        <text key={c + j} x={left + j * cell + cell / 2} y={top - 10} textAnchor="middle" fill={MUTED} fontSize="11">
          {c}
        </text>
      ))}
      {rows.map((r, i) => (
        <text key={r + i} x={left - 10} y={top + i * cell + cell / 2 + 4} textAnchor="end" fill={MUTED} fontSize="11">
          {r}
        </text>
      ))}
      {values.map((row, i) =>
        row.map((v, j) => (
          <g key={`${i}-${j}`}>
            <rect
              x={left + j * cell}
              y={top + i * cell}
              width={cell - 2}
              height={cell - 2}
              fill={ACCENT}
              fillOpacity={colorFor(Number(v), min, max)}
              stroke={GRID}
            />
            <text
              x={left + j * cell + cell / 2 - 1}
              y={top + i * cell + cell / 2 + 4}
              textAnchor="middle"
              fill={INK}
              fontSize="12"
              fontFamily="ui-monospace, monospace"
            >
              {String(v)}
            </text>
          </g>
        )),
      )}
    </svg>
  );
}

function Bars({ data }: { data: any }) {
  const labels: string[] = data?.labels ?? [];
  const values: number[] = (data?.values ?? []).map(Number);
  const max = Math.max(...values, 1);
  const w = 360;
  const h = 180;
  const barW = Math.min(48, (w - 40) / Math.max(labels.length, 1) - 10);
  return (
    <svg width={w} height={h} role="img">
      <line x1="32" y1={h - 26} x2={w - 8} y2={h - 26} stroke={GRID} />
      {values.map((v, i) => {
        const bh = (v / max) * (h - 60);
        const x = 40 + i * ((w - 48) / Math.max(values.length, 1));
        return (
          <g key={i}>
            <rect x={x} y={h - 26 - bh} width={barW} height={bh} fill={ACCENT}
              fillOpacity="0.35" stroke={ACCENT} />
            <text x={x + barW / 2} y={h - 32 - bh} textAnchor="middle" fill={INK} fontSize="10">
              {v}
            </text>
            <text x={x + barW / 2} y={h - 10} textAnchor="middle" fill={MUTED} fontSize="10">
              {labels[i] ?? i}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function Line({ data }: { data: any }) {
  const x: number[] = data?.x ?? [];
  const series: { name: string; y: number[] }[] = data?.series ?? [];
  if (!series.length || !x.length) return null;
  const all = series.flatMap((s) => s.y.map(Number));
  const min = Math.min(...all);
  const max = Math.max(...all);
  const w = 380;
  const h = 180;
  const pad = 34;
  const px = (i: number) => pad + (i / Math.max(x.length - 1, 1)) * (w - pad - 12);
  const py = (v: number) => h - pad - ((v - min) / Math.max(max - min, 1e-9)) * (h - pad - 16);
  const colors = [ACCENT, '#7dd3a0', '#7aa2f7'];

  return (
    <svg width={w} height={h} role="img">
      <line x1={pad} y1={h - pad} x2={w - 8} y2={h - pad} stroke={GRID} />
      <line x1={pad} y1={12} x2={pad} y2={h - pad} stroke={GRID} />
      {series.map((s, si) => (
        <polyline
          key={s.name + si}
          fill="none"
          stroke={colors[si % colors.length]}
          strokeWidth="1.8"
          points={s.y.map((v, i) => `${px(i)},${py(Number(v))}`).join(' ')}
        />
      ))}
      {series.map((s, si) => (
        <text key={`k${si}`} x={pad + 4} y={16 + si * 14} fill={colors[si % colors.length]} fontSize="10">
          {s.name}
        </text>
      ))}
      <text x={pad} y={h - 12} fill={MUTED} fontSize="10">
        {fmt(x[0])}
      </text>
      <text x={w - 12} y={h - 12} fill={MUTED} fontSize="10" textAnchor="end">
        {fmt(x[x.length - 1])}
      </text>
    </svg>
  );
}

function Graph({ data }: { data: any }) {
  const nodes: { id: string; label?: string }[] = data?.nodes ?? [];
  const edges: { from: string; to: string; label?: string }[] = data?.edges ?? [];
  if (!nodes.length) return null;
  const size = 260;
  const r = size / 2 - 34;
  const pos = new Map<string, { x: number; y: number }>();
  nodes.forEach((n, i) => {
    const a = (i / nodes.length) * Math.PI * 2 - Math.PI / 2;
    pos.set(n.id, { x: size / 2 + r * Math.cos(a), y: size / 2 + r * Math.sin(a) });
  });
  return (
    <svg width={size} height={size} role="img">
      {edges.map((e, i) => {
        const a = pos.get(e.from);
        const b = pos.get(e.to);
        if (!a || !b) return null;
        return (
          <g key={i}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={GRID} strokeWidth="1.2" />
            {e.label ? (
              <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 4} fill={MUTED} fontSize="9" textAnchor="middle">
                {e.label}
              </text>
            ) : null}
          </g>
        );
      })}
      {nodes.map((n) => {
        const p = pos.get(n.id)!;
        return (
          <g key={n.id}>
            <circle cx={p.x} cy={p.y} r="16" fill="none" stroke={ACCENT} />
            <text x={p.x} y={p.y + 4} textAnchor="middle" fill={INK} fontSize="10">
              {n.label ?? n.id}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function Steps({ data }: { data: any }) {
  const steps: { title: string; detail?: string }[] = data?.steps ?? [];
  return (
    <ol className="steps">
      {steps.map((s, i) => (
        <li key={i}>
          <span className="steps-n">{i + 1}</span>
          <div>
            <strong>{s.title}</strong>
            {s.detail ? <p>{s.detail}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

function fmt(v: unknown) {
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(2);
  return String(v ?? '');
}

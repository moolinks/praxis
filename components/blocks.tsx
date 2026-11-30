'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Block } from '@/lib/types';
import { CodeBlock } from './code';
import { Md, Rich } from './md';
import { Viz } from './viz';

const LABEL: Record<string, string> = {
  goal: '目标',
  analogy: '类比',
  problem: '问题',
  bruteforce: '笨办法',
  derive: '推导',
  predict: '先猜',
  template: '模板',
  code: '代码',
  trace: '手推',
  viz: '图',
  complexity: '复杂度',
  pitfall: '易错',
  homework: '作业',
  note: '补充',
};

interface Props {
  block: Block;
  index: number;
  lessonId: string;
  onAsk: (index: number) => void;
  onOpenLab?: (code: string, title?: string) => void;
  exerciseIds?: Record<string, string>;
}

export function BlockView({ block, index, lessonId, onAsk, onOpenLab, exerciseIds }: Props) {
  const [focused, setFocused] = useState(false);

  return (
    <section
      id={`b${index}`}
      className={`blk blk-${block.type} ${focused ? 'focused' : ''}`}
      onMouseEnter={() => setFocused(true)}
      onMouseLeave={() => setFocused(false)}
    >
      <div className="blk-head">
        <span className="blk-tag">{LABEL[block.type] ?? block.type}</span>
        {block.title ? <span className="blk-title">{block.title}</span> : null}
        <button className={`blk-ask ${focused ? 'on' : ''}`} onClick={() => onAsk(index)}>
          问老师
        </button>
      </div>

      <div className="blk-body">{renderBody(block, index, lessonId, onOpenLab, exerciseIds)}</div>
    </section>
  );
}

function renderBody(
  block: Block,
  index: number,
  lessonId: string,
  onOpenLab?: (code: string, title?: string) => void,
  exerciseIds?: Record<string, string>,
) {
  switch (block.type) {
    case 'goal':
      return (
        <p className="goal-text">
          <Rich text={block.text} />
        </p>
      );

    case 'analogy':
      return (
        <>
          <Md>{block.text ?? ''}</Md>
          {block.viz ? <Viz spec={block.viz} /> : null}
        </>
      );

    case 'problem':
      return (
        <div className="paper">
          <Md>{block.text ?? ''}</Md>
          {block.code ? (
            <CodeBlock code={block.code} caption={block.caption} lessonId={lessonId} blockId={block.id} onOpenLab={onOpenLab} />
          ) : null}
        </div>
      );

    case 'bruteforce':
      return (
        <>
          <Md>{block.text ?? ''}</Md>
          {block.code ? (
            <CodeBlock code={block.code} lessonId={lessonId} blockId={block.id} onOpenLab={onOpenLab} />
          ) : null}
          {block.waste ? (
            <p className="waste">
              <span>浪费在</span> {block.waste}
            </p>
          ) : null}
        </>
      );

    case 'derive':
      return (
        <ol className="derive">
          {(block.steps ?? []).map((s: any, i: number) => (
            <li key={i}>
              <div className="derive-title">
                <Rich text={s.title} />
              </div>
              <Md>{s.text ?? ''}</Md>
              {s.why ? (
                <p className="why">
                  因为 <Rich text={s.why} />
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      );

    case 'predict':
      return <Predict block={block} />;

    case 'template':
      return (
        <table className="tpl">
          <tbody>
            {(block.rows ?? []).map((r: any, i: number) => (
              <tr key={i}>
                <th>
                  <Rich text={r.q} />
                </th>
                <td>
                  <Rich text={r.a} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      );

    case 'code':
      return (
        <CodeBlock
          code={block.source ?? ''}
          lang={block.lang ?? 'python'}
          caption={block.caption}
          runnable={block.runnable !== false}
          lessonId={lessonId}
          blockId={block.id}
          onOpenLab={onOpenLab}
        />
      );

    case 'trace':
      return <Trace block={block} />;

    case 'viz':
      return <Viz spec={block.spec} />;

    case 'complexity':
      return (
        <p className="complexity">
          <Rich text={block.text} />
        </p>
      );

    case 'pitfall':
      return (
        <div className="pits">
          {(block.items ?? []).map((p: any, i: number) => (
            <div className="pit" key={i}>
              <p className="pit-wrong">
                ✕ <Rich text={p.wrong} />
              </p>
              <p className="pit-right">
                ✓ <Rich text={p.right} />
              </p>
              {p.why ? (
                <p className="pit-why">
                  <Rich text={p.why} />
                </p>
              ) : null}
            </div>
          ))}
        </div>
      );

    case 'homework':
      return (
        <div className="hw">
          {(block.items ?? []).map((item: any, i: number) => {
            const exerciseId = exerciseIds?.[`${block.id}:${i}`];
            return (
              <div className="hw-item" key={i}>
                <div className="hw-line">
                  <span className="hw-kind">{kindLabel(item.kind)}</span>
                </div>
                <div className="hw-prompt">
                  <Md>{item.prompt}</Md>
                </div>
                {item.hint ? <Hint text={item.hint} /> : null}
                {exerciseId ? (
                  <Link className="hw-open" href={`/practice/${exerciseId}`}>
                    去作答 →
                  </Link>
                ) : null}
                {item.kind === 'code' && item.starter ? (
                  <CodeBlock
                    code={item.starter}
                    editable
                    blockId={`${block.id}:hw:${i}`}
                    tests={item.tests}
                    lessonId={lessonId}
                    caption="把你的解写在这里再提交"
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      );

    case 'note':
      return <Md>{block.text ?? ''}</Md>;

    default:
      return <Md>{block.text ?? ''}</Md>;
  }
}

function Predict({ block }: { block: Block }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="predict">
      <p className="predict-q">
        <Rich text={block.prompt} />
      </p>
      {open ? (
        <div className="predict-a">
          <Md>{block.answer ?? ''}</Md>
        </div>
      ) : (
        <div className="predict-actions">
          <button onClick={() => setOpen(true)} className="reveal">
            揭晓答案
          </button>
          {block.hint ? (
            <span className="dim">
              提示：<Rich text={block.hint} />
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}

function Trace({ block }: { block: Block }) {
  const columns: string[] = block.columns ?? [];
  const rows: any[][] = block.rows ?? [];
  const [open, setOpen] = useState(!block.question);
  const hidden = block.question ? 1 : 0;

  return (
    <div className="trace">
      <div className="trace-wrap">
        <table>
          <thead>
            <tr>
              {columns.map((c, i) => (
                <th key={i} className={!open && i >= columns.length - hidden ? 'masked' : ''}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((cell, j) => (
                  <td key={j} className={!open && j >= columns.length - hidden ? 'masked' : ''}>
                    <Rich text={String(cell ?? '')} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {block.question ? (
        <div className="trace-foot">
          {open ? (
            <span className="dim">对照一下：你推的和表里一致吗？</span>
          ) : (
            <button className="reveal" onClick={() => setOpen(true)}>
              先自己推，再展开
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}

function Hint({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return open ? (
    <p className="hint">
      💡 <Rich text={text} />
    </p>
  ) : (
    <button className="ghost tiny" onClick={() => setOpen(true)}>
      看提示
    </button>
  );
}

function kindLabel(kind: string) {
  return { trace: '手推', why: '理解', variant: '变形', code: '代码' }[kind] ?? kind;
}

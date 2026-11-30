'use client';

import 'katex/dist/katex.min.css';
import ReactMarkdown from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';

const REHYPE_OPTIONS = { throwOnError: false, strict: false, output: 'html' as const };

/** Full markdown block: paragraphs, lists, tables, and $math$. */
export function Md({ children, className }: { children: string; className?: string }) {
  return (
    <div className={`md ${className ?? ''}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, REHYPE_OPTIONS]]}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

/** Block-level math + prose used for exercise prompts (keeps $$ valid). */
export function RichTextBlock({ text }: { text?: string }) {
  if (!text) return null;
  return <Md>{text}</Md>;
}

/**
 * Inline markdown for fields that live inside a sentence or a table cell.
 * Renders without the wrapping <p> so it can sit in a heading or a cell.
 */
export function Rich({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <span className="rich">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, REHYPE_OPTIONS]]}
        components={{
          p: ({ children }) => <>{children}</>,
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </span>
  );
}

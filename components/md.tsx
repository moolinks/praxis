'use client';

import 'katex/dist/katex.min.css';
import ReactMarkdown from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { highlight } from '@/lib/highlight';

const REHYPE_OPTIONS = { throwOnError: false, strict: false, output: 'html' as const };

/** Fenced code gets the same highlighter the editor uses. */
function CodeRenderer({ className, children, ...rest }: any) {
  const language = /language-(\w+)/.exec(className ?? '')?.[1];
  const text = String(children ?? '').replace(/\n$/, '');
  if (!language) {
    return (
      <code className={className} {...rest}>
        {children}
      </code>
    );
  }
  return (
    <code
      className={`${className ?? ''} tok-host`}
      dangerouslySetInnerHTML={{ __html: highlight(text, language) }}
    />
  );
}

const COMPONENTS = {
  code: CodeRenderer,
  pre: ({ children }: any) => <pre className="md-pre">{children}</pre>,
};

/** Full markdown block: paragraphs, lists, tables, code and $math$. */
export function Md({ children, className }: { children: string; className?: string }) {
  return (
    <div className={`md ${className ?? ''}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, REHYPE_OPTIONS]]}
        components={COMPONENTS}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

/** Inline markdown for sentences and table cells (no wrapping <p>). */
export function Rich({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <span className="rich">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, REHYPE_OPTIONS]]}
        components={{
          p: ({ children }: any) => <>{children}</>,
          pre: ({ children }: any) => <pre className="md-pre">{children}</pre>,
          code: CodeRenderer,
          a: ({ href, children }: any) => (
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

/** Block-level math + prose used where $$ must stay valid. */
export function RichTextBlock({ text }: { text?: string }) {
  if (!text) return null;
  return <Md>{text}</Md>;
}

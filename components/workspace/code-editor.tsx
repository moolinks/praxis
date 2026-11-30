'use client';

import { autocompletion } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, indentOnInput } from '@codemirror/language';
import { python } from '@codemirror/lang-python';
import { EditorState } from '@codemirror/state';
import { EditorView, highlightActiveLine, keymap, lineNumbers } from '@codemirror/view';
import { useEffect, useRef } from 'react';

const THEME = EditorView.theme(
  {
    '&': { backgroundColor: 'transparent', color: '#eceae5', fontSize: '13px' },
    '.cm-content': { fontFamily: 'var(--font-code)', padding: '10px 0' },
    '.cm-gutters': { backgroundColor: 'transparent', color: '#4c4d52', border: 'none' },
    '.cm-activeLine': { backgroundColor: 'rgba(255,255,255,0.03)' },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: '#9a978f' },
    '.cm-cursor': { borderLeftColor: '#e0a458' },
    '&.cm-focused': { outline: 'none' },
    '.cm-selectionBackground': { backgroundColor: 'rgba(224,164,88,0.18)' },
  },
  { dark: true },
);

interface Props {
  value: string;
  onChange: (next: string) => void;
  minHeight?: number;
}

/**
 * A compact CodeMirror used inside lesson blocks. The lesson keeps its own
 * copy of the original code; edits land in code_documents under a block key,
 * so a learner never overwrites what the model wrote.
 */
export function CodeEditor({ value, onChange, minHeight = 120 }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const emit = useRef(onChange);
  emit.current = onChange;

  useEffect(() => {
    if (!host.current || view.current) return;
    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        history(),
        highlightActiveLine(),
        indentOnInput(),
        bracketMatching(),
        autocompletion(),
        python(),
        keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
        THEME,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) emit.current(update.state.doc.toString());
        }),
      ],
    });
    view.current = new EditorView({ state, parent: host.current });
    return () => {
      view.current?.destroy();
      view.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // External reset (e.g. "恢复原文") replaces the document.
  useEffect(() => {
    const current = view.current;
    if (!current) return;
    if (current.state.doc.toString() !== value) {
      current.dispatch({ changes: { from: 0, to: current.state.doc.length, insert: value } });
    }
  }, [value]);

  return <div className="cm-host" ref={host} style={{ minHeight }} />;
}

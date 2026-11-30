const PY_KEYWORDS = new Set([
  'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue',
  'def', 'del', 'elif', 'else', 'except', 'finally', 'for', 'from', 'global', 'if', 'import', 'in',
  'is', 'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield',
]);

const JS_KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'class', 'import', 'from',
  'export', 'default', 'new', 'await', 'async', 'try', 'catch', 'finally', 'throw', 'typeof', 'instanceof',
]);

const TOKEN_RE =
  /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?''')|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_]\w*)\b/g;

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Deliberately tiny highlighter: no dependencies, works for the languages
 * these lessons actually use. Returns HTML with `<span class="tok-*">`.
 */
export function highlight(code: string, lang = 'python'): string {
  const keywords = lang === 'python' ? PY_KEYWORDS : JS_KEYWORDS;
  let out = '';
  let last = 0;

  for (const m of code.matchAll(TOKEN_RE)) {
    const index = m.index ?? 0;
    out += esc(code.slice(last, index));
    last = index + m[0].length;

    const [raw, comment, docstring, string, number, word] = m;
    let cls = '';
    if (comment) cls = 'tok-comment';
    else if (docstring) cls = 'tok-string';
    else if (string) cls = 'tok-string';
    else if (number) cls = 'tok-number';
    else if (word && keywords.has(word)) cls = 'tok-keyword';
    else if (word && /^[A-Z]/.test(word)) cls = 'tok-type';
    else if (word && code[last] === '(') cls = 'tok-fn';

    out += cls ? `<span class="${cls}">${esc(raw)}</span>` : esc(raw);
  }

  out += esc(code.slice(last));
  return out;
}

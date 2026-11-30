const BASE = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '');
const MODEL = process.env.PRAXIS_MODEL || 'deepseek-flash';
const KEY = process.env.DEEPSEEK_API_KEY || '';

export function assertConfigured() {
  if (!KEY) throw new Error('DEEPSEEK_API_KEY is not set. Copy .env.example to .env.local and fill it in.');
}

interface ChatOptions {
  model?: string;
  maxTokens?: number;
  temperature?: number;
  json?: boolean;
  signal?: AbortSignal;
}

async function request(body: unknown, signal?: AbortSignal) {
  assertConfigured();
  const res = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${KEY}` },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`LLM ${res.status}: ${text.slice(0, 400)}`);
  }
  return res;
}

/** One-shot completion that must parse as JSON. Retries once with a repair turn. */
export async function chatJSON<T>(system: string, user: string, opts: ChatOptions = {}): Promise<T> {
  const messages = [
    // DeepSeek requires the literal token "json" in the prompt for json_object mode.
    { role: 'system', content: `${system}\n\n输出格式：只输出一个 json 对象，不要解释、不要代码围栏。` },
    { role: 'user', content: user },
  ];
  const body = {
    model: opts.model || MODEL,
    messages,
    temperature: opts.temperature ?? 0.4,
    max_tokens: opts.maxTokens ?? Number(process.env.PRAXIS_MAX_TOKENS || 8000),
    response_format: { type: 'json_object' },
    stream: false,
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await request(body, opts.signal);
    const data: any = await res.json();
    const text: string = data?.choices?.[0]?.message?.content ?? '';
    try {
      return JSON.parse(stripFence(text)) as T;
    } catch {
      if (attempt === 1) throw new Error(`Model did not return valid JSON: ${text.slice(0, 300)}`);
      messages.push({ role: 'assistant', content: text } as any);
      messages.push({
        role: 'user',
        content: '你上一次的输出不是合法 JSON。请只输出 JSON 本身，不要解释、不要 markdown 代码围栏。',
      } as any);
    }
  }
  throw new Error('unreachable');
}

/** Streaming completion; yields text deltas. */
export async function* streamText(system: string, user: string, opts: ChatOptions = {}) {
  const res = await request(
    {
      model: opts.model || MODEL,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: opts.temperature ?? 0.6,
      max_tokens: opts.maxTokens ?? 3000,
      stream: true,
    },
    opts.signal,
  );
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const data = trimmed.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try {
        const parsed = JSON.parse(data);
        const delta = parsed?.choices?.[0]?.delta?.content;
        if (delta) yield delta as string;
      } catch {
        /* ignore keep-alive fragments */
      }
    }
  }
}

function stripFence(text: string): string {
  const t = text.trim();
  if (!t.startsWith('```')) return t;
  return t.replace(/^```[a-zA-Z]*\n?/, '').replace(/```$/, '').trim();
}

import { all, get, now, run, uid } from './db';

export interface LearningProfile {
  background: string;
  goals: string;
  style: string;
  depth: string;
  language: string;
  memoryEnabled: boolean;
}

export interface Memory {
  id: string;
  category: string;
  topic: string;
  observation: string;
  confidence: number;
  evidence: string[];
  status: 'pending' | 'confirmed' | 'rejected' | 'paused';
  createdAt: number;
}

const DEFAULTS: LearningProfile = {
  background: '',
  goals: '',
  style: '例子 → 原理 → 推导 → 代码',
  depth: '原理级',
  language: 'Python',
  memoryEnabled: true,
};

export function getProfile(): LearningProfile {
  const row = get<{ data: string }>("SELECT data FROM learning_profile WHERE id = 'me'");
  if (!row) return { ...DEFAULTS };
  try {
    return { ...DEFAULTS, ...JSON.parse(row.data) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveProfile(patch: Partial<LearningProfile>): LearningProfile {
  const next = { ...getProfile(), ...patch };
  run(
    `INSERT INTO learning_profile (id, data, updated_at) VALUES ('me', ?, ?)
     ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
    JSON.stringify(next),
    now(),
  );
  return next;
}

export function listMemories(): Memory[] {
  return all<any>('SELECT * FROM profile_memories ORDER BY created_at DESC').map((m) => ({
    id: m.id,
    category: m.category,
    topic: m.topic,
    observation: m.observation,
    confidence: m.confidence,
    evidence: safeArray(m.evidence),
    status: m.status,
    createdAt: m.created_at,
  }));
}

/** Only confirmed memories may ever reach a prompt. */
export function confirmedMemories(): Memory[] {
  return listMemories().filter((m) => m.status === 'confirmed');
}

export function addMemory(input: {
  category: string;
  topic: string;
  observation: string;
  confidence?: number;
  evidence?: string[];
}) {
  const id = uid('mem_');
  run(
    `INSERT INTO profile_memories (id, category, topic, observation, confidence, evidence, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    id,
    input.category,
    input.topic,
    input.observation,
    Math.max(0, Math.min(1, input.confidence ?? 0.5)),
    JSON.stringify(input.evidence ?? []),
    now(),
    now(),
  );
  return id;
}

export function setMemoryStatus(id: string, status: string) {
  if (!['pending', 'confirmed', 'rejected', 'paused'].includes(status)) return false;
  run('UPDATE profile_memories SET status = ?, updated_at = ? WHERE id = ?', status, now(), id);
  return true;
}

export function deleteMemory(id: string) {
  run('DELETE FROM profile_memories WHERE id = ?', id);
}

function safeArray(text: string | null): string[] {
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

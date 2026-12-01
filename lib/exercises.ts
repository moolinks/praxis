import { all, get, now, run, tx, uid } from './db';
import { chatJSON } from './llm';
import {
  EXERCISE_CHAT_SYSTEM,
  EXERCISE_EVAL_SYSTEM,
  exerciseChatUser,
  exerciseEvalUser,
} from './prompts';
import { buildLearnerContext } from './ai/context';
import type { Block } from './types';

export type ExerciseType = 'why' | 'trace' | 'variant' | 'code' | 'math';
export type ExerciseStatus = 'not_started' | 'in_progress' | 'submitted' | 'mastered';

export interface Exercise {
  id: string;
  courseId: string;
  lessonId: string;
  blockId: string;
  slot: string;
  idx: number;
  type: ExerciseType;
  prompt: string;
  hints: string[];
  starter?: string | null;
  tests: { name?: string; args?: unknown[]; expect?: unknown }[];
  draft?: string | null;
  status: ExerciseStatus;
  lessonTitle?: string;
  courseTitle?: string;
}

export interface Attempt {
  id: string;
  answer: string;
  verdict?: string | null;
  score?: number | null;
  feedback?: string | null;
  attemptNo: number;
  createdAt: number;
}

export interface SyncResult {
  ids: Record<string, string>;
  created: number;
  updated: number;
  archived: number;
}

/**
 * Materialises homework blocks into exercises, keyed by a stable slot
 * (homework-block ordinal : item index) so rewriting a lesson reuses the same
 * row — attempts survive, removed items are archived instead of orphaned.
 */
export function syncExercises(lessonId: string): SyncResult {
  const lesson = get<{ id: string; course_id: string; blocks: string }>(
    'SELECT id, course_id, blocks FROM lessons WHERE id = ?',
    lessonId,
  );
  if (!lesson) return { ids: {}, created: 0, updated: 0, archived: 0 };

  const blocks = JSON.parse(lesson.blocks) as Block[];
  const ids: Record<string, string> = {};
  const seen = new Set<string>();
  const ts = now();

  return tx(() => {
    let created = 0;
    let updated = 0;
    let ordinal = 0;

    for (const block of blocks) {
      if (block.type !== 'homework') continue;
      const items = Array.isArray(block.items) ? block.items : [];

      items.forEach((item: any, index: number) => {
        const slot = `${ordinal}:${index}`;
        seen.add(slot);

        const existing =
          get<{ id: string }>('SELECT id FROM exercises WHERE lesson_id = ? AND slot = ?', lessonId, slot) ??
          get<{ id: string }>(
            'SELECT id FROM exercises WHERE lesson_id = ? AND block_id = ? AND idx = ?',
            lessonId,
            block.id,
            index,
          );

        const type = (['why', 'trace', 'variant', 'code', 'math'].includes(item.kind)
          ? item.kind
          : 'why') as ExerciseType;
        const hints = Array.isArray(item.hints)
          ? item.hints
          : typeof item.hint === 'string'
            ? [item.hint]
            : [];
        const tests = Array.isArray(item.tests) ? item.tests : [];
        const starter = typeof item.starter === 'string' ? item.starter : null;

        if (existing) {
          run(
            `UPDATE exercises
                SET block_id = ?, slot = ?, type = ?, prompt = ?, hints = ?,
                    starter = ?, tests = ?, archived = 0
              WHERE id = ?`,
            block.id,
            slot,
            type,
            String(item.prompt ?? '（没有题面）'),
            JSON.stringify(hints),
            starter,
            JSON.stringify(tests),
            existing.id,
          );
          ids[`${block.id}:${index}`] = existing.id;
          updated += 1;
        } else {
          const id = uid('ex_');
          run(
            `INSERT INTO exercises
               (id, course_id, lesson_id, block_id, idx, slot, type, prompt, hints,
                starter, tests, status, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_started', ?)`,
            id,
            lesson.course_id,
            lessonId,
            block.id,
            index,
            slot,
            type,
            String(item.prompt ?? '（没有题面）'),
            JSON.stringify(hints),
            starter,
            JSON.stringify(tests),
            ts,
          );
          ids[`${block.id}:${index}`] = id;
          created += 1;
        }
      });

      ordinal += 1;
    }

    let archived = 0;
    for (const row of all<{ id: string; slot: string }>(
      'SELECT id, slot FROM exercises WHERE lesson_id = ? AND archived = 0',
      lessonId,
    )) {
      if (!seen.has(row.slot)) {
        run('UPDATE exercises SET archived = 1 WHERE id = ?', row.id);
        archived += 1;
      }
    }

    return { ids, created, updated, archived };
  });
}

/** Back-compat alias used by the lesson page. */
export function materializeExercises(lessonId: string): Record<string, string> {
  return syncExercises(lessonId).ids;
}

export function listExercises(filter: { status?: string; courseId?: string } = {}): Exercise[] {
  const where: string[] = ['e.archived = 0'];
  const params: unknown[] = [];

  if (filter.status && filter.status !== 'all') {
    if (filter.status === 'todo') {
      where.push("e.status IN ('not_started', 'in_progress')");
    } else {
      where.push('e.status = ?');
      params.push(filter.status);
    }
  }
  if (filter.courseId) {
    where.push('e.course_id = ?');
    params.push(filter.courseId);
  }

  return all<any>(
    `SELECT e.*, l.title AS lesson_title, c.title AS course_title
       FROM exercises e
       JOIN lessons l ON l.id = e.lesson_id
       JOIN courses c ON c.id = e.course_id
      WHERE ${where.join(' AND ')}
      ORDER BY e.created_at DESC, e.idx`,
    ...params,
  ).map(mapExercise);
}

export function getExercise(id: string): Exercise | null {
  const row = get<any>(
    `SELECT e.*, l.title AS lesson_title, c.title AS course_title
       FROM exercises e
       JOIN lessons l ON l.id = e.lesson_id
       JOIN courses c ON c.id = e.course_id
      WHERE e.id = ?`,
    id,
  );
  return row ? mapExercise(row) : null;
}

export function attemptsFor(exerciseId: string): Attempt[] {
  return all<any>(
    'SELECT * FROM exercise_attempts WHERE exercise_id = ? ORDER BY created_at',
    exerciseId,
  ).map((a) => ({
    id: a.id,
    answer: a.answer,
    verdict: a.verdict,
    score: a.score,
    feedback: a.feedback,
    attemptNo: a.attempt_no,
    createdAt: a.created_at,
  }));
}

export function messagesFor(exerciseId: string) {
  return all<any>(
    'SELECT role, content, created_at FROM exercise_messages WHERE exercise_id = ? ORDER BY created_at',
    exerciseId,
  ).map((m) => ({ role: m.role, content: m.content, at: m.created_at }));
}

/** Autosaved answer draft; never graded, never counted as an attempt. */
export function saveDraft(exerciseId: string, draft: string) {
  run('UPDATE exercises SET draft = ? WHERE id = ?', draft.slice(0, 40_000), exerciseId);
}

export interface RunEvidence {
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  cases?: { name?: string; pass: boolean; got: unknown; expect: unknown }[];
}

export async function submitAttempt(
  exerciseId: string,
  answer: string,
  evidence?: RunEvidence,
) {
  const exercise = getExercise(exerciseId);
  if (!exercise) throw new Error('作业不存在');

  const history = attemptsFor(exerciseId);
  const context = buildLearnerContext({ task: 'exercise', lessonId: exercise.lessonId });

  const verdict = await chatJSON<any>(
    EXERCISE_EVAL_SYSTEM,
    exerciseEvalUser({
      exercise: {
        type: exercise.type,
        prompt: exercise.prompt,
        hints: exercise.hints,
        tests: exercise.tests,
      },
      lesson: exercise.lessonTitle ?? '',
      answer,
      attempts: history.map((a) => ({ answer: a.answer, verdict: a.verdict })),
      evidence,
      learnerContext: context.text,
    }),
    { temperature: 0.3, maxTokens: 1800 },
  );

  const result = {
    verdict: ['correct', 'partial', 'incorrect'].includes(verdict?.verdict)
      ? (verdict.verdict as string)
      : 'partial',
    score: Number.isFinite(verdict?.score) ? Math.max(0, Math.min(100, Number(verdict.score))) : null,
    feedback: String(verdict?.feedback ?? '').slice(0, 4000),
    question: String(verdict?.question ?? '').slice(0, 500),
    mastered: Boolean(verdict?.mastered),
  };

  const status: ExerciseStatus = result.mastered
    ? 'mastered'
    : result.verdict === 'correct'
      ? 'submitted'
      : 'in_progress';

  const attemptNo = tx(() => {
    const row = get<{ n: number }>(
      'SELECT COALESCE(MAX(attempt_no), 0) + 1 AS n FROM exercise_attempts WHERE exercise_id = ?',
      exerciseId,
    );
    const next = row?.n ?? 1;

    run(
      `INSERT INTO exercise_attempts (id, exercise_id, answer, verdict, score, feedback, attempt_no, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      uid('at_'),
      exerciseId,
      answer,
      result.verdict,
      result.score,
      result.feedback,
      next,
      now(),
    );
    run('UPDATE exercises SET status = ?, draft = NULL WHERE id = ?', status, exerciseId);
    if (result.question) {
      run(
        'INSERT INTO exercise_messages (id, exercise_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)',
        uid('em_'),
        exerciseId,
        'assistant',
        result.question,
        now(),
      );
    }
    return next;
  });

  return {
    attempt: { ...result, attemptNo },
    status,
  };
}

export async function replyToExercise(exerciseId: string, question: string) {
  const exercise = getExercise(exerciseId);
  if (!exercise) throw new Error('作业不存在');
  const attempts = attemptsFor(exerciseId);
  const history = messagesFor(exerciseId);
  const context = buildLearnerContext({ task: 'exercise', lessonId: exercise.lessonId });

  const reply = await chatJSON<any>(
    EXERCISE_CHAT_SYSTEM,
    exerciseChatUser({
      exercise: { type: exercise.type, prompt: exercise.prompt, hints: exercise.hints },
      lesson: exercise.lessonTitle ?? '',
      attempts: attempts.map((a) => ({ answer: a.answer, verdict: a.verdict, score: a.score })),
      messages: history.slice(-6).map((m) => ({ role: m.role, content: m.content })),
      question,
      learnerContext: context.text,
    }),
    { temperature: 0.5, maxTokens: 1500 },
  );

  const text = String(reply?.reply ?? '').slice(0, 3000);
  tx(() => {
    run(
      'INSERT INTO exercise_messages (id, exercise_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)',
      uid('em_'),
      exerciseId,
      'user',
      question,
      now(),
    );
    run(
      'INSERT INTO exercise_messages (id, exercise_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)',
      uid('em_'),
      exerciseId,
      'assistant',
      text,
      now(),
    );
  });

  return { reply: text, hint: String(reply?.hint ?? ''), reveal: String(reply?.reveal ?? '') };
}

export function exerciseCounts() {
  const rows = all<{ status: string; n: number }>(
    'SELECT status, COUNT(*) AS n FROM exercises WHERE archived = 0 GROUP BY status',
  );
  const by = Object.fromEntries(rows.map((r) => [r.status, r.n]));
  return {
    all: rows.reduce((sum, r) => sum + r.n, 0),
    todo: (by.not_started ?? 0) + (by.in_progress ?? 0),
    submitted: by.submitted ?? 0,
    mastered: by.mastered ?? 0,
  };
}

function mapExercise(row: any): Exercise {
  return {
    id: row.id,
    courseId: row.course_id,
    lessonId: row.lesson_id,
    blockId: row.block_id,
    slot: row.slot ?? '',
    idx: row.idx,
    type: row.type,
    prompt: row.prompt,
    hints: safeJson(row.hints, []),
    starter: row.starter ?? null,
    tests: safeJson(row.tests, []),
    draft: row.draft ?? null,
    status: row.status,
    lessonTitle: row.lesson_title,
    courseTitle: row.course_title,
  };
}

function safeJson(text: string | null, fallback: unknown) {
  if (!text) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

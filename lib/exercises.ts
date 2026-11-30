import { all, get, now, run, uid } from './db';
import { chatJSON } from './llm';
import { EXERCISE_CHAT_SYSTEM, EXERCISE_EVAL_SYSTEM, exerciseChatUser, exerciseEvalUser } from './prompts';
import type { Block } from './types';

export type ExerciseType = 'why' | 'trace' | 'variant' | 'code' | 'math';
export type ExerciseStatus = 'not_started' | 'in_progress' | 'submitted' | 'mastered';

export interface Exercise {
  id: string;
  courseId: string;
  lessonId: string;
  blockId: string;
  idx: number;
  type: ExerciseType;
  prompt: string;
  hints: string[];
  reference?: string | null;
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

interface LessonRow {
  id: string;
  course_id: string;
  title: string;
  blocks: string;
}

/** Turns homework blocks into first-class exercises (idempotent). */
export function materializeExercises(lessonId: string): number {
  const lesson = get<LessonRow>('SELECT id, course_id, title, blocks FROM lessons WHERE id = ?', lessonId);
  if (!lesson) return 0;

  let created = 0;
  const blocks = JSON.parse(lesson.blocks) as Block[];
  const ts = now();

  for (const block of blocks) {
    if (block.type !== 'homework') continue;
    const items = Array.isArray(block.items) ? block.items : [];
    items.forEach((item: any, index: number) => {
      const exists = get<{ id: string }>(
        'SELECT id FROM exercises WHERE lesson_id = ? AND block_id = ? AND idx = ?',
        lessonId,
        block.id,
        index,
      );
      if (exists) return;

      const hints = Array.isArray(item.hints)
        ? item.hints
        : typeof item.hint === 'string'
          ? [item.hint]
          : [];

      run(
        `INSERT INTO exercises (id, course_id, lesson_id, block_id, idx, type, prompt, hints, reference, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_started', ?)`,
        uid('ex_'),
        lesson.course_id,
        lessonId,
        block.id,
        index,
        ['why', 'trace', 'variant', 'code', 'math'].includes(item.kind) ? item.kind : 'why',
        String(item.prompt ?? '（没有题面）'),
        JSON.stringify(hints),
        item.starter ?? null,
        ts,
      );
      created += 1;
    });
  }
  return created;
}

export function listExercises(filter: { status?: string; courseId?: string } = {}): Exercise[] {
  const where: string[] = [];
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

  const rows = all<any>(
    `SELECT e.*, l.title AS lesson_title, c.title AS course_title
       FROM exercises e
       JOIN lessons l ON l.id = e.lesson_id
       JOIN courses c ON c.id = e.course_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY e.created_at DESC, e.idx`,
    ...params,
  );

  return rows.map(mapExercise);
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

/** Grades one answer and advances the exercise's state. */
export async function submitAttempt(exerciseId: string, answer: string) {
  const exercise = getExercise(exerciseId);
  if (!exercise) throw new Error('作业不存在');

  const history = attemptsFor(exerciseId);
  const verdict = await chatJSON<any>(
    EXERCISE_EVAL_SYSTEM,
    exerciseEvalUser({
      exercise: { type: exercise.type, prompt: exercise.prompt, hints: exercise.hints },
      lesson: exercise.lessonTitle ?? '',
      answer,
      attempts: history.map((a) => ({ answer: a.answer, verdict: a.verdict })),
    }),
    { temperature: 0.3, maxTokens: 1800 },
  );

  const attempt = {
    id: uid('at_'),
    verdict: ['correct', 'partial', 'incorrect'].includes(verdict?.verdict) ? verdict.verdict : 'partial',
    score: Number.isFinite(verdict?.score) ? Math.max(0, Math.min(100, Number(verdict.score))) : null,
    feedback: String(verdict?.feedback ?? '').slice(0, 4000),
    question: String(verdict?.question ?? '').slice(0, 500),
    mastered: Boolean(verdict?.mastered),
  };

  run(
    `INSERT INTO exercise_attempts (id, exercise_id, answer, verdict, score, feedback, attempt_no, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    attempt.id,
    exerciseId,
    answer,
    attempt.verdict,
    attempt.score,
    attempt.feedback,
    history.length + 1,
    now(),
  );

  const status: ExerciseStatus = attempt.mastered
    ? 'mastered'
    : attempt.verdict === 'correct'
      ? 'submitted'
      : 'in_progress';
  run('UPDATE exercises SET status = ? WHERE id = ?', status, exerciseId);

  if (attempt.question) {
    run(
      'INSERT INTO exercise_messages (id, exercise_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)',
      uid('em_'),
      exerciseId,
      'assistant',
      attempt.question,
      now(),
    );
  }

  return {
    attempt: {
      id: attempt.id,
      verdict: attempt.verdict,
      score: attempt.score,
      feedback: attempt.feedback,
      question: attempt.question,
      attemptNo: history.length + 1,
    },
    status,
  };
}

export async function replyToExercise(exerciseId: string, question: string) {
  const exercise = getExercise(exerciseId);
  if (!exercise) throw new Error('作业不存在');
  const attempts = attemptsFor(exerciseId);
  const history = messagesFor(exerciseId);

  const reply = await chatJSON<any>(
    EXERCISE_CHAT_SYSTEM,
    exerciseChatUser({
      exercise: { type: exercise.type, prompt: exercise.prompt, hints: exercise.hints },
      lesson: exercise.lessonTitle ?? '',
      attempts: attempts.map((a) => ({ answer: a.answer, verdict: a.verdict, score: a.score })),
      messages: history.slice(-6).map((m) => ({ role: m.role, content: m.content })),
      question,
    }),
    { temperature: 0.5, maxTokens: 1500 },
  );

  const text = String(reply?.reply ?? '').slice(0, 3000);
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

  return {
    reply: text,
    hint: String(reply?.hint ?? ''),
    reveal: String(reply?.reveal ?? ''),
  };
}

export function exerciseCounts() {
  const rows = all<{ status: string; n: number }>(
    'SELECT status, COUNT(*) AS n FROM exercises GROUP BY status',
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
    idx: row.idx,
    type: row.type,
    prompt: row.prompt,
    hints: safeJson(row.hints, []),
    reference: row.reference,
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

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

/** Bump when SCHEMA gains a table or an ALTER is needed. */
const MIGRATION_LEVEL = 4;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subtitle TEXT,
  source_kind TEXT NOT NULL,
  audience TEXT NOT NULL,
  brief TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS lessons (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  title TEXT NOT NULL,
  objective TEXT NOT NULL,
  kind TEXT NOT NULL,
  blocks TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS lessons_course ON lessons(course_id, idx);
CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL,
  lesson_id TEXT,
  kind TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS notes_course ON notes(course_id, created_at);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  lesson_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  meta TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_lesson ON messages(lesson_id, created_at);

/* ---- execution: a run is a first-class, cancellable task -------------- */
CREATE TABLE IF NOT EXISTS code_runs (
  id TEXT PRIMARY KEY,
  lesson_id TEXT,
  code TEXT NOT NULL,
  status TEXT NOT NULL,
  result TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS code_runs_created ON code_runs(created_at DESC);

/* Every event of every run, so a refresh or a restart can replay output. */
CREATE TABLE IF NOT EXISTS run_events (
  run_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  type TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (run_id, seq)
);

CREATE TABLE IF NOT EXISTS code_documents (
  id TEXT PRIMARY KEY,
  course_id TEXT,
  lesson_id TEXT,
  name TEXT NOT NULL,
  content TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS code_versions (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  content TEXT NOT NULL,
  source TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

/* ---- long-term learning: exercises, progress, profile ---------------- */
CREATE TABLE IF NOT EXISTS exercises (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  block_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  slot TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL,
  prompt TEXT NOT NULL,
  hints TEXT NOT NULL DEFAULT '[]',
  reference TEXT,
  starter TEXT,
  tests TEXT NOT NULL DEFAULT '[]',
  draft TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'not_started',
  created_at INTEGER NOT NULL,
  UNIQUE (lesson_id, block_id, idx)
);
CREATE INDEX IF NOT EXISTS exercises_course ON exercises(course_id, lesson_id);

CREATE TABLE IF NOT EXISTS exercise_attempts (
  id TEXT PRIMARY KEY,
  exercise_id TEXT NOT NULL,
  answer TEXT NOT NULL,
  verdict TEXT,
  score INTEGER,
  feedback TEXT,
  attempt_no INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS attempts_exercise ON exercise_attempts(exercise_id, created_at);

CREATE TABLE IF NOT EXISTS exercise_messages (
  id TEXT PRIMARY KEY,
  exercise_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ex_messages ON exercise_messages(exercise_id, created_at);

CREATE TABLE IF NOT EXISTS lesson_progress (
  lesson_id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL,
  visited_at INTEGER NOT NULL,
  completed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS learning_profile (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS profile_memories (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  topic TEXT NOT NULL,
  observation TEXT NOT NULL,
  confidence REAL NOT NULL DEFAULT 0.5,
  evidence TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  filename TEXT,
  mime TEXT,
  content_hash TEXT,
  extracted_text TEXT NOT NULL,
  chars INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS course_sources (
  course_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (course_id, source_id)
);
`;

/** Additive migrations for databases created before the current schema. */
function migrate(db: DatabaseSync, from: number) {
  const statements: string[] = [];
  if (from < 4) {
    statements.push("ALTER TABLE courses ADD COLUMN category TEXT NOT NULL DEFAULT ''");
  }
  if (from < 3) {
    statements.push(
      "ALTER TABLE exercises ADD COLUMN slot TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE exercises ADD COLUMN starter TEXT",
      "ALTER TABLE exercises ADD COLUMN tests TEXT NOT NULL DEFAULT '[]'",
      'ALTER TABLE exercises ADD COLUMN draft TEXT',
      'ALTER TABLE exercises ADD COLUMN archived INTEGER NOT NULL DEFAULT 0',
    );
  }
  for (const sql of statements) {
    try {
      db.exec(sql);
    } catch {
      /* already present */
    }
  }
}

/** Indexes that depend on migrated columns, created after migrate(). */
const POST_MIGRATION_INDEXES = 'CREATE INDEX IF NOT EXISTS exercises_slot ON exercises(lesson_id, slot)';

function open(): DatabaseSync {
  const dir = join(process.cwd(), 'data');
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, 'app.db'));
  db.exec('PRAGMA journal_mode = WAL');
  // Several Next workers may open the same file (build, dev, route handlers).
  db.exec('PRAGMA busy_timeout = 4000');
  db.exec('PRAGMA foreign_keys = ON');

  const { user_version: version } = db.prepare('PRAGMA user_version').get() as {
    user_version: number;
  };
  db.exec(SCHEMA);
  if (version < MIGRATION_LEVEL) {
    migrate(db, version);
    db.exec(`PRAGMA user_version = ${MIGRATION_LEVEL}`);
  }

  // Runs cannot survive a process restart: mark the orphans instead of leaving
  // the UI waiting on a run that will never finish. Best effort: a parallel
  // worker holding the write lock must never break startup.
  try {
    db.exec("UPDATE code_runs SET status = 'interrupted' WHERE status IN ('running', 'starting')");
  } catch {
    /* another worker is writing; it will do the same sweep */
  }
  return db;
}

const g = globalThis as unknown as { __praxisDb?: DatabaseSync };
export const db: DatabaseSync = g.__praxisDb ?? (g.__praxisDb = open());

export function all<T = any>(sql: string, ...params: any[]): T[] {
  return db.prepare(sql).all(...params) as T[];
}

export function get<T = any>(sql: string, ...params: any[]): T | undefined {
  return db.prepare(sql).get(...params) as T | undefined;
}

export function run(sql: string, ...params: any[]) {
  return db.prepare(sql).run(...params);
}

/** Run several writes atomically. */
export function tx<T>(fn: () => T): T {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* nothing to roll back */
    }
    throw error;
  }
}

export function now() {
  return Date.now();
}

export function uid(prefix = ''): string {
  return prefix + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
}

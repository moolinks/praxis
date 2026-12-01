export type SourceKind = 'topic' | 'text' | 'docs';

export interface CourseSource {
  id: string;
  title: string;
  quote?: string;
}

export interface Concept {
  name: string;
  why: string;
  confidence?: 'high' | 'low';
}

export interface Brief {
  title: string;
  subtitle?: string;
  topic: string;
  audience: string;
  depth: 'intro' | 'working' | 'deep';
  prerequisites: string[];
  concepts: Concept[];
  misconceptions: { wrong: string; why: string }[];
  sources: CourseSource[];
  conflicts?: { a: string; b: string; why: string }[];
  assessmentIdeas: string[];
}

export type BlockType =
  | 'goal'
  | 'analogy'
  | 'problem'
  | 'bruteforce'
  | 'derive'
  | 'predict'
  | 'template'
  | 'code'
  | 'trace'
  | 'viz'
  | 'complexity'
  | 'pitfall'
  | 'homework'
  | 'note';

export interface Block {
  id: string;
  type: BlockType;
  [key: string]: any;
}

export interface VizSpec {
  kind: 'bars' | 'line' | 'matrix' | 'graph' | 'steps';
  title?: string;
  data: any;
}

export interface TestCase {
  name?: string;
  args?: any[];
  method?: string;
  expect?: any;
}

export interface HomeworkItem {
  kind: 'trace' | 'why' | 'variant' | 'code' | 'math';
  prompt: string;
  hint?: string;
  tests?: TestCase[];
  starter?: string;
}

export interface LessonMeta {
  id: string;
  idx: number;
  title: string;
  objective: string;
  kind: 'concept' | 'algorithm' | 'problem' | 'paper';
}

export interface Course {
  id: string;
  title: string;
  subtitle?: string;
  sourceKind: SourceKind;
  audience: string;
  brief: Brief;
  createdAt: number;
  lessons: LessonMeta[];
}

export interface RunResult {
  stdout: string;
  stderr: string;
  exit: number;
  durationMs: number;
  cases?: { name?: string; pass: boolean; got: any; expect: any }[];
  images?: string[];
  error?: string;
}

export type TutorAction = 'ask' | 'explain_more' | 'simplify' | 'example' | 'challenge';

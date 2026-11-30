/**
 * The environment a learner's Python process is allowed to see.
 *
 * Anything not on this list is dropped: the app's own secrets
 * (DEEPSEEK_API_KEY, DATABASE_URL, ...) must never be reachable from
 * submitted code. This is the fix for the env leak, not a full sandbox.
 */
const ALLOWED_EXACT = new Set([
  'PATH',
  'PATHEXT',
  'SystemRoot',
  'SYSTEMROOT',
  'SystemDrive',
  'WINDIR',
  'TEMP',
  'TMP',
  'TMPDIR',
  'LANG',
  'LC_ALL',
  'LC_CTYPE',
  'USERPROFILE',
  'HOME',
  'APPDATA',
  'LOCALAPPDATA',
  'NUMBER_OF_PROCESSORS',
  'PROCESSOR_ARCHITECTURE',
]);

/** Variables we set ourselves, never inherited. */
const OVERRIDES: Record<string, string> = {
  PYTHONIOENCODING: 'utf-8',
  PYTHONUTF8: '1',
  PYTHONDONTWRITEBYTECODE: '1',
  MPLBACKEND: 'Agg',
  MPLCONFIGDIR: '',
  PYTHONNOUSERSITE: '1',
};

export function safePythonEnv(workdir: string, extra: Record<string, string> = {}) {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (ALLOWED_EXACT.has(key) || ALLOWED_EXACT.has(key.toUpperCase())) env[key] = value;
  }
  Object.assign(env, OVERRIDES, { MPLCONFIGDIR: workdir }, extra);
  return env;
}

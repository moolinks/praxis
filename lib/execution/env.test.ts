import { describe, expect, it } from 'vitest';
import { safePythonEnv } from './env';

describe('safePythonEnv', () => {
  it('never leaks application secrets', () => {
    process.env.DEEPSEEK_API_KEY = 'sk-should-not-leak';
    process.env.DATABASE_URL = 'postgres://secret';

    const env = safePythonEnv('C:\\tmp\\work');

    expect(env.DEEPSEEK_API_KEY).toBeUndefined();
    expect(env.DATABASE_URL).toBeUndefined();
    expect(Object.keys(env).some((k) => /SECRET|TOKEN|PASSWORD|API_KEY/i.test(k))).toBe(false);
  });

  it('keeps the variables a Python process actually needs', () => {
    const env = safePythonEnv('/tmp/work');
    expect(env.PYTHONUTF8).toBe('1');
    expect(env.MPLBACKEND).toBe('Agg');
    expect(env.MPLCONFIGDIR).toBe('/tmp/work');
  });
});

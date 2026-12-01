import { confirmedMemories, getProfile, type LearningProfile, type Memory } from '../profile';

export type LearnerTask = 'course' | 'lesson' | 'exercise' | 'code';

export interface LearnerContext {
  profile: LearningProfile;
  memories: Memory[];
  /** Ready to paste into a prompt; empty string when nothing is known. */
  text: string;
}

/**
 * One place that decides what the model knows about the learner.
 *
 * Only confirmed memories are used, and only when long-term memory is on.
 * Tasks can weight this differently later; today every task gets the same
 * compact block, which is enough for the profile to actually change teaching.
 */
export function buildLearnerContext(opts: { task: LearnerTask; lessonId?: string }): LearnerContext {
  const profile = getProfile();
  const memories = profile.memoryEnabled ? confirmedMemories().slice(0, 8) : [];

  const lines: string[] = [];
  if (profile.background) lines.push(`- 背景：${profile.background}`);
  if (profile.goals) lines.push(`- 当前目标：${profile.goals}`);
  if (profile.style) lines.push(`- 偏好讲法：${profile.style}`);
  if (profile.depth) lines.push(`- 解释深度：${profile.depth}`);
  if (profile.language) lines.push(`- 代码语言：${profile.language}`);

  if (memories.length) {
    lines.push(
      `- 已确认的观察（用得上才用，不要生硬套用）：\n${memories
        .map((m) => `  · [${m.category}] ${m.topic || m.observation}：${m.observation}`)
        .join('\n')}`,
    );
  }

  const text = lines.length
    ? `学生画像（长期记录，请据此调整讲法、难度和举例）：\n${lines.join('\n')}\n\n`
    : '';

  return { profile, memories, text };
}

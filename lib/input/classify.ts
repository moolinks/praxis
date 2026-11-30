export type IntentKind = 'topic' | 'text' | 'docs';

export interface Intent {
  kind: IntentKind;
  confidence: number;
  reason: string;
}

const CITATION = /(参考文献|references|et al\.|\[\d+\]\s|arxiv|doi:|https?:\/\/)/i;
const HEADING = /^#{1,6}\s/m;

/**
 * Decides what the learner handed us without making them pick a tab.
 * Deliberately heuristic: cheap, explainable, and always overridable in the UI.
 */
export function classifyInput(input: { text: string; fileCount: number }): Intent {
  const text = input.text.trim();

  if (input.fileCount > 0) {
    return {
      kind: 'docs',
      confidence: 0.98,
      reason: `带了 ${input.fileCount} 份文件，按材料处理`,
    };
  }

  if (!text) return { kind: 'topic', confidence: 0, reason: '' };

  const paragraphs = text.split(/\n\s*\n/).filter(Boolean).length;
  const hasNewline = text.includes('\n');

  if (CITATION.test(text) || HEADING.test(text)) {
    return { kind: 'text', confidence: 0.9, reason: '有标题或引用痕迹，按原始材料处理' };
  }

  if (text.length >= 400 || paragraphs >= 3) {
    return { kind: 'text', confidence: 0.85, reason: `较长（${text.length} 字、${paragraphs} 段），按原始材料处理` };
  }

  if (text.length >= 120 && hasNewline) {
    return { kind: 'text', confidence: 0.6, reason: '多行内容，倾向按材料处理' };
  }

  if (text.length <= 120) {
    return { kind: 'topic', confidence: 0.75, reason: '像一句话的学习意图，按主题处理' };
  }

  return { kind: 'text', confidence: 0.5, reason: '内容偏长，按材料处理（可切换）' };
}

export const INTENT_LABEL: Record<IntentKind, string> = {
  topic: '主题',
  text: '原始材料',
  docs: '文档',
};

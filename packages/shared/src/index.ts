export const AI_MEMORY_KINDS = ['mnemonic', 'analogy', 'speed', 'knowledgeSummary', 'cheatSheet'] as const;
export const MEMORY_AID_KINDS = AI_MEMORY_KINDS;

export type AiMemoryKind = (typeof AI_MEMORY_KINDS)[number];
export type MemoryAidKind = AiMemoryKind;

export interface PublicAppConfig {
  practice: {
    defaultBatchSize: number;
    wrongFavoriteMax: number;
    cramPackMax: number;
    maxBatchSize: number;
  };
  exam: {
    defaultQuestionCount: number;
    minQuestionCount: number;
    maxQuestionCount: number;
    defaultDurationMinutes: number;
    maxDurationMinutes: number;
  };
  studyPlan: {
    defaultDailyGoal: number;
    maxDailyGoal: number;
    defaultTargetScore: number;
    maxTargetScore: number;
    defaultReminderTime: string;
  };
  ai: {
    memoryAidKinds: readonly AiMemoryKind[];
  };
}

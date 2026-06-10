export declare const AI_MEMORY_KINDS: readonly ["mnemonic", "analogy", "speed", "knowledgeSummary", "cheatSheet"];
export declare const MEMORY_AID_KINDS: readonly ["mnemonic", "analogy", "speed", "knowledgeSummary", "cheatSheet"];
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

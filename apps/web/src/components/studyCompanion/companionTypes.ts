export type CompanionFeedback = 'correct' | 'wrong' | 'idle';

export type CompanionActionId = 'feed' | 'pet' | 'sleep' | 'coax' | 'encourage';

export type CompanionDialogSource =
  | 'tap'
  | 'studyPrompt'
  | 'feed'
  | 'pet'
  | 'sleep'
  | 'coax'
  | 'encourage'
  | 'celebrate'
  | 'comfort'
  | 'story';

export type CompanionMood = 'calm' | 'happy' | 'proud' | 'comforting' | 'sleepy' | 'shy';

export type CompanionDialogContext = {
  answeredCount: number;
  correctStreak: number;
  isActive: boolean;
  lastFeedback: CompanionFeedback;
  affectionLevel?: number;
  elapsedStudyMinutes?: number;
  lastActionId?: CompanionActionId;
};

export type CompanionActionState = {
  activeActionId: CompanionActionId | null;
  activeUntil: number;
  cooldownUntilByActionId: Partial<Record<CompanionActionId, number>>;
};

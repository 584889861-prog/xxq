export type CompanionFeedback = 'correct' | 'wrong' | 'idle';
export type CompanionDialogSource = 'tap' | 'studyPrompt';

export type CompanionDialogContext = {
  answeredCount: number;
  correctStreak: number;
  isActive: boolean;
  lastFeedback: CompanionFeedback;
};

type CompanionDialogGroup =
  | 'idle'
  | 'firstStep'
  | 'progress'
  | 'streak'
  | 'correct'
  | 'wrong'
  | 'tap'
  | 'studyPrompt';

export const COMPANION_RANDOM_MESSAGE_INTERVAL_MS = 90_000;
export const COMPANION_TRANSIENT_MESSAGE_DURATION_MS = 8_500;

export const COMPANION_DIALOG_LIBRARY: Record<CompanionDialogGroup, readonly string[]> = {
  idle: [
    '选一组题，我们轻轻开始。',
    '不用一口气变强，先坐下来就是胜利。',
    '我已经准备好了，等你挑一组题。',
  ],
  firstStep: [
    '先做一题就好，我在旁边陪你。',
    '第一题不用快，稳稳看完题干。',
    '开始的时候慢一点没关系，手感会醒过来。',
  ],
  progress: [
    '已经完成 {answeredCount} 题，节奏不错。',
    '你已经推进 {answeredCount} 题了，这不是一点点进度。',
    '第 {answeredCount} 题已经走过，继续保持这个小节奏。',
  ],
  streak: [
    '连续答对 {correctStreak} 题，手感已经起来了。',
    '{correctStreak} 连对，今天的状态很可靠。',
    '连对 {correctStreak} 题，给自己记一笔漂亮的正反馈。',
  ],
  correct: [
    '答对了，给自己一点正反馈。',
    '很好，这题你拿下了。',
    '判断很稳，继续把下一题也拆开。',
  ],
  wrong: [
    '错题只是定位器，看完解析就赚到了。',
    '这题暴露了一个盲点，刚好现在补掉。',
    '先别急着否定自己，我们把原因抓出来。',
  ],
  tap: [
    '我在呢。要不要再做一题给我看看？',
    '被你发现我在偷看进度了。今天已经很努力啦。',
    '嗯？想休息十秒也可以，但别把状态放跑。',
    '你点我一下，我就给你加一点勇气。',
    '我会陪你把这一组题刷完，慢慢来。',
  ],
  studyPrompt: [
    '肩膀放松一点，眼睛扫题干关键词。',
    '喝口水也可以，然后我们继续下一题。',
    '如果犯困，就只要求自己再完成一题。',
    '现在不用追求完美，先把题目往前推进。',
    '你已经在学习了，这件事本身就很厉害。',
  ],
};

export function createCompanionMessage(context: CompanionDialogContext): string {
  if (!context.isActive) {
    return COMPANION_DIALOG_LIBRARY.idle[0]!;
  }
  if (context.lastFeedback === 'correct' && context.correctStreak >= 3) {
    return formatCompanionDialogLine(COMPANION_DIALOG_LIBRARY.streak[0]!, context);
  }
  if (context.lastFeedback === 'correct') {
    return COMPANION_DIALOG_LIBRARY.correct[0]!;
  }
  if (context.lastFeedback === 'wrong') {
    return COMPANION_DIALOG_LIBRARY.wrong[0]!;
  }
  if (context.answeredCount > 0) {
    return formatCompanionDialogLine(COMPANION_DIALOG_LIBRARY.progress[0]!, context);
  }
  return COMPANION_DIALOG_LIBRARY.firstStep[0]!;
}

export function selectCompanionDialogLine(
  source: CompanionDialogSource,
  context: CompanionDialogContext,
  seed: number,
): string {
  const dialogGroup = resolveCompanionDialogGroup(source, context);
  const dialogLines = COMPANION_DIALOG_LIBRARY[dialogGroup];
  const selectedLine = dialogLines[Math.abs(seed) % dialogLines.length] ?? createCompanionMessage(context);
  return formatCompanionDialogLine(selectedLine, context);
}

function resolveCompanionDialogGroup(
  source: CompanionDialogSource,
  context: CompanionDialogContext,
): CompanionDialogGroup {
  if (source === 'tap') {
    return 'tap';
  }
  if (!context.isActive) {
    return 'idle';
  }
  if (context.lastFeedback === 'wrong') {
    return 'wrong';
  }
  if (context.correctStreak >= 3) {
    return 'streak';
  }
  if (context.answeredCount > 0) {
    return 'progress';
  }
  return 'studyPrompt';
}

function formatCompanionDialogLine(line: string, context: CompanionDialogContext): string {
  return line
    .replace(/\{answeredCount\}/gu, String(context.answeredCount))
    .replace(/\{correctStreak\}/gu, String(context.correctStreak));
}

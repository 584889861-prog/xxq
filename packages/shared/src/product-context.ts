export const AI_TRAINER_QUESTION_BANK_EXAM_ID = 2026070501;

export interface ProductContext {
  key: 'ai-trainer';
  brandName: '人工智能训练师刷题';
  shortName: '人工智能训练师';
  examName: '人工智能训练师初赛理论';
  questionBankExamId: 2026070501;
  totalQuestions: 500;
}

export const ACTIVE_PRODUCT_CONTEXT: ProductContext = {
  key: 'ai-trainer',
  brandName: '人工智能训练师刷题',
  shortName: '人工智能训练师',
  examName: '人工智能训练师初赛理论',
  questionBankExamId: AI_TRAINER_QUESTION_BANK_EXAM_ID,
  totalQuestions: 500,
};

export function resolveActiveQuestionBankId(
  questionBanks: readonly { id: number; examId: number }[],
): number {
  const activeQuestionBank = questionBanks.find(({ examId }) => (
    examId === ACTIVE_PRODUCT_CONTEXT.questionBankExamId
  ));
  if (!activeQuestionBank) {
    throw new Error('活动人工智能题库未出现在题库列表中');
  }
  return activeQuestionBank.id;
}

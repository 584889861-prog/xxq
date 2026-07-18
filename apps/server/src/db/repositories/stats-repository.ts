import type { QuestionBankScope, StudyStats } from '../repository.js';

export interface StatsRepository {
  getStats(userId: number, scope: QuestionBankScope): Promise<StudyStats>;
}

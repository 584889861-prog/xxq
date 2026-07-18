import type { QuestionBankScope, StudyPlan, TodayStudyTask, UpsertStudyPlanInput } from '../repository.js';

export interface StudyPlanRepository {
  upsertStudyPlan(userId: number, input: UpsertStudyPlanInput, scope: QuestionBankScope): Promise<StudyPlan>;
  getStudyPlan(userId: number, scope: QuestionBankScope): Promise<StudyPlan | null>;
  getTodayStudyTask(userId: number, scope: QuestionBankScope): Promise<TodayStudyTask>;
}

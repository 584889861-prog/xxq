import type { StudyPlan, TodayStudyTask, UpsertStudyPlanInput } from '../repository.js';

export interface StudyPlanRepository {
  upsertStudyPlan(userId: number, input: UpsertStudyPlanInput): Promise<StudyPlan>;
  getStudyPlan(userId: number): Promise<StudyPlan | null>;
  getTodayStudyTask(userId: number): Promise<TodayStudyTask>;
}

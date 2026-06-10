import type { StudyPlan, TodayStudyTask } from '../repository.js';

export interface StudyPlanRepository {
  upsertStudyPlan(userId: number, input: { examDate: string; dailyGoal: number; targetScore?: number; reminderTime?: string | null }): Promise<StudyPlan>;
  getStudyPlan(userId: number): Promise<StudyPlan | null>;
  getTodayStudyTask(userId: number): Promise<TodayStudyTask>;
}

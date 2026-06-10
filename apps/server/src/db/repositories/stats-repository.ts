import type { StudyStats } from '../repository.js';

export interface StatsRepository {
  getStats(userId: number): Promise<StudyStats>;
}

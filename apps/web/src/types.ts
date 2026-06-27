
import type { ReactNode } from 'react';
import type { PracticeMode as SharedPracticeMode, PracticeRunMode as SharedPracticeRunMode } from '@xqq-study/shared';
import type { ExamReport, ExamSession, PracticeSession, StudyQuestion } from './api/client';

export type ViewName = 'dashboard' | 'learning' | 'practice' | 'review' | 'wrong' | 'favorite' | 'exam' | 'stats' | 'bank' | 'plan' | 'updates';
export type PracticeMode = SharedPracticeMode;
export type PracticeRunMode = SharedPracticeRunMode;
export type MemorizeDisplayMode = 'questionFirst' | 'answerFirst' | 'optionsMasked' | 'answerMasked' | 'explanationMasked';

export interface ExamStartOptions {
  questionCount?: number;
  durationMinutes?: number;
  questionTypes?: string[];
  questionTypePoints?: Record<string, number>;
}

export interface NavigationItem {
  key: ViewName;
  label: string;
  icon: ReactNode;
  priority: 'primary' | 'secondary';
}

export interface PracticeState {
  session: PracticeSession;
  questions: StudyQuestion[];
  title: string;
  runMode: PracticeRunMode;
}

export interface ExamState {
  exam: ExamSession;
  questions: StudyQuestion[];
  report: ExamReport | null;
  draft?: ExamDraftState;
}

export interface ExamDraftState {
  answerMap: Record<number, string[]>;
  currentIndex: number;
  questionElapsedSecondsMap: Record<number, number>;
  remainingSeconds: number;
}

export interface AiSimilarQuestionDraft {
  question: string;
  referenceAnswer: string;
  explanation: string;
  type?: string;
  options?: string[];
}

export interface LoginFormValues {
  username: string;
  password: string;
}

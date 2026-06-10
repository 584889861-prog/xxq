
import type { ReactNode } from 'react';
import type { ExamReport, ExamSession, PracticeSession, StudyQuestion } from './api/client';

export type ViewName = 'dashboard' | 'practice' | 'wrong' | 'favorite' | 'exam' | 'stats' | 'bank' | 'plan';
export type PracticeMode = 'sequential' | 'random' | 'chapter' | 'knowledge' | 'wrong' | 'favorite' | 'unattempted' | 'highFrequency' | 'highFrequencyWrong' | 'reviewDue' | 'cramPack' | 'repeat';
export type PracticeRunMode = 'normal' | 'memorize' | 'speed';
export type MemorizeDisplayMode = 'questionFirst' | 'answerFirst' | 'optionsMasked' | 'answerMasked' | 'explanationMasked';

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

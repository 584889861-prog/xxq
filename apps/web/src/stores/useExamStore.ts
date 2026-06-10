import { create } from 'zustand';
import type { ExamSession } from '@/api/client';

interface ExamState {
  examState: ExamSession | null;
  setExamState: (state: ExamSession | null) => void;
}

export const useExamStore = create<ExamState>((set) => ({
  examState: null,
  setExamState: (state) => set({ examState: state }),
}));

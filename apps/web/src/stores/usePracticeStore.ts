import { create } from 'zustand';
import type { PracticeSession } from '@/api/client';

interface PracticeState {
  practiceState: PracticeSession | null;
  setPracticeState: (state: PracticeSession | null) => void;
}

export const usePracticeStore = create<PracticeState>((set) => ({
  practiceState: null,
  setPracticeState: (state) => set({ practiceState: state }),
}));

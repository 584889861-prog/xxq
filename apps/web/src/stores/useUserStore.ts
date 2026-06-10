import { create } from 'zustand';
import type { User } from '@/api/client';

interface UserState {
  user: User | null;
  darkMode: boolean;
  mobileMenuOpen: boolean;
  setUser: (user: User | null) => void;
  toggleDarkMode: () => void;
  setMobileMenuOpen: (open: boolean) => void;
}

export const useUserStore = create<UserState>((set) => ({
  user: null,
  darkMode: false,
  mobileMenuOpen: false,
  setUser: (user) => set({ user }),
  toggleDarkMode: () => set((state) => ({ darkMode: !state.darkMode })),
  setMobileMenuOpen: (open) => set({ mobileMenuOpen: open }),
}));

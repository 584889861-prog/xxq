
import { useEffect, useState } from 'react';
import { App as AntdApp } from 'antd';
import {
  ApiRequestError,
  apiRequest,
  subscribeAuthExpired,
  type CategoryResponse,
  type ExamSession,
  type PracticeSession,
  type StatsOverview,
  type StudyQuestion,
  type User,
} from '../api/client';
import { AUTH_EXPIRED_MESSAGE_DURATION_SECONDS, AUTH_EXPIRED_MESSAGE_KEY } from '../appConstants';
import { EXAM_CONSTANTS, PRACTICE_LIMITS } from '../constants';
import type { ExamState, PracticeMode, PracticeRunMode, PracticeState, ViewName } from '../types';

export function useAppController() {
  const { message } = AntdApp.useApp();
  const [user, setUser] = useState<User | null>(null);
  const [stats, setStats] = useState<StatsOverview | null>(null);
  const [categories, setCategories] = useState<CategoryResponse | null>(null);
  const [activeView, setActiveView] = useState<ViewName>('dashboard');
  const [practiceState, setPracticeState] = useState<PracticeState | null>(null);
  const [examState, setExamState] = useState<ExamState | null>(null);
  const [darkMode, setDarkMode] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => subscribeAuthExpired((authMessage) => {
    clearSessionState(authMessage);
    message.warning({
      key: AUTH_EXPIRED_MESSAGE_KEY,
      content: authMessage,
      duration: AUTH_EXPIRED_MESSAGE_DURATION_SECONDS,
    });
  }), [message]);

  useEffect(() => {
    apiRequest<{ user: User }>('/api/auth/me')
      .then((response) => {
        setUser(response.user);
        return refreshDashboard();
      })
      .catch(() => setUser(null))
      .finally(() => setIsLoading(false));
  }, []);

  async function refreshDashboard() {
    const [statsResponse, categoryResponse] = await Promise.all([
      apiRequest<StatsOverview>('/api/stats/overview'),
      apiRequest<CategoryResponse>('/api/banks/1/categories'),
    ]);
    setStats(statsResponse);
    setCategories(categoryResponse);
  }

  async function handleLogin(username: string, password: string) {
    setErrorMessage('');
    const response = await apiRequest<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setUser(response.user);
    await refreshDashboard();
  }

  async function handleLogout() {
    setMobileMenuOpen(false);
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) {
        return;
      }
      throw error;
    }
    clearSessionState();
  }

  function clearSessionState(nextErrorMessage = '') {
    setUser(null);
    setPracticeState(null);
    setExamState(null);
    setStats(null);
    setCategories(null);
    setActiveView('dashboard');
    setMobileMenuOpen(false);
    setErrorMessage(nextErrorMessage);
  }

  function openView(viewName: ViewName) {
    setMobileMenuOpen(false);
    setActiveView(viewName);
  }

  async function startPractice(mode: PracticeMode, title: string, extra: Record<string, unknown> = {}, runMode: PracticeRunMode = 'normal') {
    setErrorMessage('');
    setMobileMenuOpen(false);
    const defaultPracticeLimit = mode === 'wrong' || mode === 'favorite'
      ? PRACTICE_LIMITS.WRONG_FAVORITE_MAX
      : mode === 'cramPack'
        ? PRACTICE_LIMITS.CRAM_PACK_MAX
        : PRACTICE_LIMITS.DEFAULT_BATCH_SIZE;
    const response = await apiRequest<{ session: PracticeSession }>('/api/practice/sessions', {
      method: 'POST',
      body: JSON.stringify({ mode, limit: defaultPracticeLimit, ...extra }),
    });
    const sessionQuestionsPath = '/api/practice/sessions/' + response.session.id + '/questions';
    const questionsResponse = await apiRequest<{ questions: StudyQuestion[] }>(sessionQuestionsPath);
    setPracticeState({ session: response.session, questions: questionsResponse.questions, title, runMode });
    let viewName: ViewName = 'practice';
    if (mode === 'wrong') {
      viewName = 'wrong';
    } else if (mode === 'favorite') {
      viewName = 'favorite';
    }
    setActiveView(viewName);
  }

  async function startExam() {
    setErrorMessage('');
    setMobileMenuOpen(false);
    const response = await apiRequest<{ exam: ExamSession; questions: StudyQuestion[] }>('/api/exams', {
      method: 'POST',
      body: JSON.stringify({
        questionCount: EXAM_CONSTANTS.DEFAULT_QUESTION_COUNT,
        durationMinutes: EXAM_CONSTANTS.DEFAULT_DURATION_MINUTES,
      }),
    });
    setExamState({ exam: response.exam, questions: response.questions, report: null });
    setActiveView('exam');
  }

  async function activateNavigation(viewName: ViewName) {
    if (viewName === 'practice') {
      await startPractice('sequential', '顺序刷题');
      return;
    }

    if (viewName === 'wrong') {
      await startPractice('wrong', '错题本');
      return;
    }

    if (viewName === 'favorite') {
      await startPractice('favorite', '收藏题');
      return;
    }

    if (viewName === 'exam') {
      await startExam();
      return;
    }

    openView(viewName);
  }

  return {
    user,
    stats,
    categories,
    activeView,
    practiceState,
    examState,
    darkMode,
    mobileMenuOpen,
    isLoading,
    errorMessage,
    setExamState,
    setErrorMessage,
    refreshDashboard,
    handleLogin,
    handleLogout,
    openView,
    startPractice,
    startExam,
    activateNavigation,
    toggleDarkMode: () => setDarkMode((value) => !value),
  };
}

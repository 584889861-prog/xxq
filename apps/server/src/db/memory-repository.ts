import bcrypt from 'bcryptjs';
import { buildHeuristicClassification } from '../core/classification.js';
import { judgeAnswer, normalizeReferenceAnswer } from '../core/scoring.js';
import type { Question } from '../core/types.js';
import type {
  AnswerRecordResult,
  AppUser,
  CreatePracticeInput,
  ExamAnswerInput,
  ExamReport,
  ExamSession,
  MasteryState,
  PracticeSession,
  QuestionState,
  RepositorySeedQuestion,
  StudyQuestion,
  StudyRepository,
  StudyStats
} from './repository.js';

interface CreateMemoryRepositoryInput {
  username: string;
  password: string;
  questions: Question[];
}

interface InternalAnswerRecord {
  userId: number;
  questionId: number;
  isCorrect: boolean;
  elapsedSeconds: number;
  answeredAt: Date;
  source: 'practice' | 'exam';
}

interface InternalExamSession extends ExamSession {
  reports: ExamReport | null;
}

const DEFAULT_USER_ID = 1;
const DEFAULT_LIMIT = 20;

export async function createMemoryRepository(input: CreateMemoryRepositoryInput): Promise<StudyRepository> {
  const passwordHash = await bcrypt.hash(input.password, 10);
  const classifications = buildHeuristicClassification(input.questions);
  const seedQuestions = input.questions.map<RepositorySeedQuestion>((question) => {
    const classification = classifications.find((item) => item.questionNumber === question.questionNumber);
    if (!classification) {
      throw new Error(`Missing classification for question ${question.questionNumber}`);
    }
    return { question, classification };
  });

  return new MemoryRepository(input.username, passwordHash, seedQuestions);
}

class MemoryRepository implements StudyRepository {
  private readonly user: AppUser;
  private readonly questions = new Map<number, StudyQuestion>();
  private readonly questionStates = new Map<string, QuestionState>();
  private readonly practiceSessions = new Map<number, PracticeSession>();
  private readonly examSessions = new Map<number, InternalExamSession>();
  private readonly answerRecords: InternalAnswerRecord[] = [];
  private nextPracticeSessionId = 1;
  private nextExamSessionId = 1;

  constructor(
    username: string,
    private readonly passwordHash: string,
    seedQuestions: RepositorySeedQuestion[]
  ) {
    this.user = { id: DEFAULT_USER_ID, username };

    for (const seedQuestion of seedQuestions) {
      this.questions.set(seedQuestion.question.questionNumber, {
        ...seedQuestion.question,
        id: seedQuestion.question.questionNumber,
        chapter: seedQuestion.classification.chapter,
        knowledgePoint: seedQuestion.classification.knowledgePoint,
        difficulty: seedQuestion.classification.difficulty,
        tags: seedQuestion.classification.tags,
        state: this.getOrCreateState(DEFAULT_USER_ID, seedQuestion.question.questionNumber)
      });
    }
  }

  async verifyLogin(username: string, password: string): Promise<AppUser | null> {
    if (username !== this.user.username) {
      return null;
    }

    const passwordMatches = await bcrypt.compare(password, this.passwordHash);
    return passwordMatches ? this.user : null;
  }

  async getUserById(userId: number): Promise<AppUser | null> {
    return userId === this.user.id ? this.user : null;
  }

  async getCategories(userId: number) {
    const questions = this.getAllQuestionsForUser(userId);
    const chapterMap = new Map<string, { name: string; questionCount: number; answered: number; correct: number }>();
    const typeMap = new Map<string, number>();
    const difficultyMap = new Map<string, number>();

    for (const question of questions) {
      const chapterStats = chapterMap.get(question.chapter) ?? { name: question.chapter, questionCount: 0, answered: 0, correct: 0 };
      chapterStats.questionCount += 1;
      chapterStats.answered += question.state.answeredCount;
      chapterStats.correct += question.state.correctCount;
      chapterMap.set(question.chapter, chapterStats);
      typeMap.set(question.type, (typeMap.get(question.type) ?? 0) + 1);
      difficultyMap.set(question.difficulty, (difficultyMap.get(question.difficulty) ?? 0) + 1);
    }

    return {
      chapters: [...chapterMap.values()].map((chapterStats) => ({
        name: chapterStats.name,
        questionCount: chapterStats.questionCount,
        answered: chapterStats.answered,
        correctRate: toRate(chapterStats.correct, chapterStats.answered)
      })),
      questionTypes: [...typeMap.entries()].map(([type, questionCount]) => ({ type, questionCount })),
      difficulties: [...difficultyMap.entries()].map(([difficulty, questionCount]) => ({ difficulty, questionCount }))
    };
  }

  async createPracticeSession(input: CreatePracticeInput): Promise<PracticeSession> {
    let selectedQuestions = this.getAllQuestionsForUser(input.userId);

    if (input.mode === 'chapter' && input.chapter) {
      selectedQuestions = selectedQuestions.filter((question) => question.chapter === input.chapter);
    }
    if (input.mode === 'wrong') {
      selectedQuestions = selectedQuestions.filter((question) => question.state.wrongCount > 0);
    }
    if (input.mode === 'favorite') {
      selectedQuestions = selectedQuestions.filter((question) => question.state.isFavorite);
    }
    if (input.type) {
      selectedQuestions = selectedQuestions.filter((question) => question.type === input.type);
    }
    if (input.difficulty) {
      selectedQuestions = selectedQuestions.filter((question) => question.difficulty === input.difficulty);
    }
    if (input.mode === 'random') {
      selectedQuestions = shuffleQuestions(selectedQuestions);
    }

    const limit = input.limit ?? (input.mode === 'sequential' ? DEFAULT_LIMIT : selectedQuestions.length);
    const questionIds = selectedQuestions.slice(0, limit).map((question) => question.id);
    const session: PracticeSession = {
      id: this.nextPracticeSessionId,
      mode: input.mode,
      questionIds,
      createdAt: new Date().toISOString()
    };
    this.nextPracticeSessionId += 1;
    this.practiceSessions.set(session.id, session);

    return session;
  }

  async getPracticeSession(_userId: number, sessionId: number): Promise<PracticeSession | null> {
    return this.practiceSessions.get(sessionId) ?? null;
  }

  async getPracticeQuestions(userId: number, sessionId: number): Promise<StudyQuestion[]> {
    const session = this.practiceSessions.get(sessionId);
    if (!session) {
      return [];
    }

    return session.questionIds.map((questionId) => this.getQuestionForUser(userId, questionId)).filter(isStudyQuestion);
  }

  async recordPracticeAnswer(input: {
    userId: number;
    sessionId: number;
    questionId: number;
    answers: string[];
    elapsedSeconds: number;
  }): Promise<AnswerRecordResult> {
    const session = this.practiceSessions.get(input.sessionId);
    if (!session || !session.questionIds.includes(input.questionId)) {
      throw new Error('Question is not part of this practice session');
    }

    return this.recordAnswer(input.userId, input.questionId, input.answers, input.elapsedSeconds, 'practice');
  }

  async updateQuestionState(input: {
    userId: number;
    questionId: number;
    isFavorite?: boolean;
    mastery?: MasteryState | null;
  }): Promise<QuestionState> {
    const state = this.getOrCreateState(input.userId, input.questionId);
    if (typeof input.isFavorite === 'boolean') {
      state.isFavorite = input.isFavorite;
    }
    if (input.mastery !== undefined) {
      state.mastery = input.mastery;
    }
    return state;
  }

  async createExam(input: { userId: number; questionCount: number; durationMinutes: number }): Promise<ExamSession> {
    const questionIds = shuffleQuestions(this.getAllQuestionsForUser(input.userId))
      .slice(0, input.questionCount)
      .map((question) => question.id);
    const examSession: InternalExamSession = {
      id: this.nextExamSessionId,
      questionIds,
      durationMinutes: input.durationMinutes,
      startedAt: new Date().toISOString(),
      submittedAt: null,
      reports: null
    };
    this.nextExamSessionId += 1;
    this.examSessions.set(examSession.id, examSession);
    return examSession;
  }

  async getExamQuestions(userId: number, examId: number): Promise<StudyQuestion[]> {
    const examSession = this.examSessions.get(examId);
    if (!examSession) {
      return [];
    }

    return examSession.questionIds.map((questionId) => this.getQuestionForUser(userId, questionId)).filter(isStudyQuestion);
  }

  async submitExam(input: { userId: number; examId: number; answers: ExamAnswerInput[] }): Promise<ExamReport> {
    const examSession = this.examSessions.get(input.examId);
    if (!examSession) {
      throw new Error('Exam not found');
    }
    if (examSession.submittedAt) {
      const duplicateSubmitError = new Error('Exam already submitted');
      duplicateSubmitError.name = 'ConflictError';
      throw duplicateSubmitError;
    }

    let correctCount = 0;
    let elapsedSeconds = 0;
    const wrongQuestionIds: number[] = [];

    for (const questionId of examSession.questionIds) {
      const answer = input.answers.find((item) => item.questionId === questionId);
      const answerResult = await this.recordAnswer(input.userId, questionId, answer?.answers ?? [], answer?.elapsedSeconds ?? 0, 'exam');
      elapsedSeconds += answer?.elapsedSeconds ?? 0;
      if (answerResult.result.isCorrect) {
        correctCount += 1;
      } else {
        wrongQuestionIds.push(questionId);
      }
    }

    examSession.submittedAt = new Date().toISOString();
    examSession.reports = {
      examId: examSession.id,
      totalQuestions: examSession.questionIds.length,
      correctCount,
      score: toRate(correctCount, examSession.questionIds.length),
      elapsedSeconds,
      wrongQuestionIds
    };

    return examSession.reports;
  }

  async getStats(userId: number): Promise<StudyStats> {
    const userAnswerRecords = this.answerRecords.filter((record) => record.userId === userId);
    const totalAnswered = userAnswerRecords.length;
    const correctCount = userAnswerRecords.filter((record) => record.isCorrect).length;
    const todayKey = new Date().toISOString().slice(0, 10);
    const todayAnswered = userAnswerRecords.filter((record) => record.answeredAt.toISOString().slice(0, 10) === todayKey).length;
    const elapsedTotal = userAnswerRecords.reduce((total, record) => total + record.elapsedSeconds, 0);
    const questions = this.getAllQuestionsForUser(userId);
    const wrongCount = questions.filter((question) => question.state.wrongCount > 0 && question.state.correctCount === 0).length;
    const favoriteCount = questions.filter((question) => question.state.isFavorite).length;

    return {
      totalAnswered,
      correctRate: toRate(correctCount, totalAnswered),
      wrongCount,
      favoriteCount,
      todayAnswered,
      averageElapsedSeconds: totalAnswered === 0 ? 0 : Math.round(elapsedTotal / totalAnswered),
      chapterAccuracy: this.buildChapterAccuracy(userId),
      weakKnowledgePoints: this.buildWeakKnowledgePoints(userId),
      examTrend: [...this.examSessions.values()]
        .filter((examSession) => examSession.reports && examSession.submittedAt)
        .map((examSession) => ({
          examId: examSession.id,
          score: examSession.reports?.score ?? 0,
          submittedAt: examSession.submittedAt ?? ''
        }))
    };
  }

  private recordAnswer(
    userId: number,
    questionId: number,
    answers: string[],
    elapsedSeconds: number,
    source: 'practice' | 'exam'
  ): AnswerRecordResult {
    const question = this.getQuestionForUser(userId, questionId);
    if (!question) {
      throw new Error(`Question ${questionId} not found`);
    }

    const referenceAnswer = normalizeReferenceAnswer(question.referenceAnswer, question.type);
    const result = judgeAnswer(question.type, referenceAnswer, answers);
    const state = this.getOrCreateState(userId, questionId);
    state.answeredCount += 1;
    state.lastAnsweredAt = new Date().toISOString();
    if (result.isCorrect) {
      state.correctCount += 1;
    } else {
      state.wrongCount += 1;
    }

    this.answerRecords.push({
      userId,
      questionId,
      isCorrect: result.isCorrect,
      elapsedSeconds,
      answeredAt: new Date(),
      source
    });

    return {
      result,
      question: this.getQuestionForUser(userId, questionId)!,
      state
    };
  }

  private getAllQuestionsForUser(userId: number): StudyQuestion[] {
    return [...this.questions.values()]
      .sort((left, right) => left.id - right.id)
      .map((question) => ({
        ...question,
        state: this.getOrCreateState(userId, question.id)
      }));
  }

  private getQuestionForUser(userId: number, questionId: number): StudyQuestion | null {
    const question = this.questions.get(questionId);
    if (!question) {
      return null;
    }

    return {
      ...question,
      state: this.getOrCreateState(userId, questionId)
    };
  }

  private getOrCreateState(userId: number, questionId: number): QuestionState {
    const stateKey = `${userId}:${questionId}`;
    const existingState = this.questionStates.get(stateKey);
    if (existingState) {
      return existingState;
    }

    const state: QuestionState = {
      questionId,
      isFavorite: false,
      mastery: null,
      wrongCount: 0,
      correctCount: 0,
      answeredCount: 0,
      lastAnsweredAt: null
    };
    this.questionStates.set(stateKey, state);
    return state;
  }

  private buildChapterAccuracy(userId: number): StudyStats['chapterAccuracy'] {
    const chapterStats = new Map<string, { answered: number; correct: number }>();

    for (const record of this.answerRecords.filter((item) => item.userId === userId)) {
      const question = this.questions.get(record.questionId);
      if (!question) {
        continue;
      }
      const stats = chapterStats.get(question.chapter) ?? { answered: 0, correct: 0 };
      stats.answered += 1;
      if (record.isCorrect) {
        stats.correct += 1;
      }
      chapterStats.set(question.chapter, stats);
    }

    return [...chapterStats.entries()].map(([chapter, stats]) => ({
      chapter,
      answered: stats.answered,
      correctRate: toRate(stats.correct, stats.answered)
    }));
  }

  private buildWeakKnowledgePoints(userId: number): StudyStats['weakKnowledgePoints'] {
    const knowledgeStats = new Map<string, { wrongCount: number; answered: number }>();

    for (const record of this.answerRecords.filter((item) => item.userId === userId)) {
      const question = this.questions.get(record.questionId);
      if (!question) {
        continue;
      }
      const stats = knowledgeStats.get(question.knowledgePoint) ?? { wrongCount: 0, answered: 0 };
      stats.answered += 1;
      if (!record.isCorrect) {
        stats.wrongCount += 1;
      }
      knowledgeStats.set(question.knowledgePoint, stats);
    }

    return [...knowledgeStats.entries()]
      .filter(([, stats]) => stats.wrongCount > 0)
      .sort((left, right) => right[1].wrongCount - left[1].wrongCount)
      .slice(0, 8)
      .map(([knowledgePoint, stats]) => ({
        knowledgePoint,
        wrongCount: stats.wrongCount,
        answered: stats.answered
      }));
  }
}

function shuffleQuestions<T>(questions: T[]): T[] {
  return [...questions].sort(() => Math.random() - 0.5);
}

function toRate(correctCount: number, totalCount: number): number {
  if (totalCount === 0) {
    return 0;
  }
  return Math.round((correctCount / totalCount) * 100);
}

function isStudyQuestion(question: StudyQuestion | null): question is StudyQuestion {
  return question !== null;
}

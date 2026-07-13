import bcrypt from 'bcryptjs';
import { ACTIVE_PRODUCT_CONTEXT, compareCoursewareChapterNames, comparePracticeQuestionTypes } from '@xqq-study/shared';
import { buildHeuristicClassification } from '../core/classification.js';
import { BadRequestError, ConflictError, NotFoundError } from '../core/errors.js';
import { normalizeQuestionImagesForStorage } from '../core/question-bank.js';
import { judgeAnswer, normalizeReferenceAnswer } from '../core/scoring.js';
import type { Question } from '../core/types.js';
import { EXAM_CONSTANTS, PRACTICE_LIMITS, STUDY_PLAN_CONSTANTS, USER_PROFILE_CONSTANTS } from '../constants.js';
import {
  buildLearningCenterResponse,
  createLearningQuestionSnapshot,
} from '../learning-center/learning-center.js';
import {
  calculateWeightedExamScore,
  normalizeExamQuestionTypePoints,
  normalizeExamQuestionTypes,
} from './exam-settings.js';
import type {
  AnswerRecordResult,
  AppUser,
  CreatePracticeInput,
  ExamAnswerInput,
  ExamReport,
  ExamSession,
  ListWrongBookQuestionsInput,
  MarkWrongReasonInput,
  MasteryState,
  PracticeRunMode,
  PracticeSession,
  QuestionBankScope,
  QuestionInteraction,
  QuestionInteractions,
  QuestionState,
  RepositorySeedQuestion,
  SearchQuestionsInput,
  StudyBaseLevel,
  TodayReviewPlan,
  GetTodayReviewPlanInput,
  ReviewStudyMode,
  ReviewTaskIntensity,
  StudyPlanIntensity,
  StudyQuestion,
  StudyPlan,
  StudyRepository,
  StudyStats,
  TodayStudyTask,
  UpsertUserProfileSettingsInput,
  UpsertStudyPlanInput,
  UpdateQuestionInput,
  UserProfilePracticeMode,
  UserProfileSettings,
  WrongAttemptHistory,
  WrongBookQuestionDetail,
  WrongBookSummary,
  WrongQuestionCard,
  WrongReasonRecord
} from './repository.js';
import {
  buildTodayReviewPlan,
  type ReviewPlanQuestionCandidate,
} from './review-plan.js';
import {
  resolveReviewStateAfterAnswer,
  resolveReviewStateForManualMastery,
} from './review-schedule.js';
import { buildStudyGoalInsights } from './study-goal.js';
import { buildDailyTaskItems, buildForgettingReminderPlan, buildGeneratedStudyPlanPreview, buildStudyCatchUpPlan, buildStudyLoopSteps, buildStudyPhases, buildStudySprintPlan, calculateRemainingDays, createFutureLocalDateKey } from './study-loop.js';
import {
  buildWeakTrainingRecommendations,
  type WeakTrainingSourceStats,
} from './weak-training.js';
import {
  answersHaveSameValues,
  countContinuousCorrectFromNewestFirst,
  createLocalDateKey,
  createWrongBookRecommendation,
  createWrongBookSummary,
  createWrongQuestionStemSummary,
  inferWrongReasonType,
  isWrongBookQuestionInCategory,
  normalizeWrongBookLimit,
  normalizeWrongBookOffset,
  resolveWrongReviewPriority,
  resolveWrongStatus,
} from './wrong-book.js';

interface CreateMemoryRepositoryInput {
  username: string;
  password: string;
  questions?: Question[];
  questionBanks?: Array<{
    examId: number;
    questions: Question[];
  }>;
}

interface InternalAnswerRecord {
  id: number;
  userId: number;
  questionId: number;
  submittedAnswer: string[];
  isCorrect: boolean;
  elapsedSeconds: number;
  answeredAt: Date;
  source: 'practice' | 'exam';
}

interface InternalWrongReasonRecord extends WrongReasonRecord {
  userId: number;
}

interface InternalExamSession extends ExamSession {
  userId: number;
  questionBankExamId: number;
  reports: ExamReport | null;
}

const DEFAULT_USER_ID = 1;
const DEFAULT_LIMIT = 20;
const MASTERED_CORRECT_STREAK = 3;
const IMPORTANT_WRONG_THRESHOLD = 2;
const ANSWER_SOURCE_PRACTICE = 'practice';
const ANSWER_SOURCE_EXAM = 'exam';
const DAILY_ANSWER_TREND_DAYS = 14;
const KNOWLEDGE_MASTERY_LIMIT = 12;
const STUDY_BASE_LEVEL_VALUES = new Set<StudyBaseLevel>(['zero', 'basic', 'review']);
const STUDY_PLAN_INTENSITY_VALUES = new Set<StudyPlanIntensity>(['light', 'standard', 'sprint']);
const USER_PROFILE_PRACTICE_MODE_VALUES = new Set<UserProfilePracticeMode>(['sequential', 'random', 'unattempted', 'cramPack', 'repeat']);
const PRACTICE_RUN_MODE_VALUES = new Set<PracticeRunMode>(['normal', 'memorize', 'speed']);
const REVIEW_TASK_INTENSITY_VALUES = new Set<ReviewTaskIntensity>(['quick', 'standard', 'complete']);
const REVIEW_STUDY_MODE_VALUES = new Set<ReviewStudyMode>(['answer', 'memorize', 'mixed']);
const ADDITIONAL_BANK_QUESTION_ID_OFFSET = 100_000;
const FIRST_MEMORY_QUESTION_BANK_DATABASE_ID = 1;
const QUESTION_BANK_NOT_FOUND_ERROR_MESSAGE = '题库不存在';
const STUDY_PLAN_QUESTION_BANK_MISMATCH_ERROR_MESSAGE = '学习计划题库与当前题库不匹配';
const EXCLUDED_SCORED_QUESTION_TAGS = new Set(['疑义待确认', '疑义待裁决']);

export async function createMemoryRepository(input: CreateMemoryRepositoryInput): Promise<StudyRepository> {
  const passwordHash = await bcrypt.hash(input.password, 10);
  const seedQuestions = createSeedQuestions(input);
  const questionBankExamIds = input.questionBanks?.map((questionBank) => questionBank.examId)
    ?? [ACTIVE_PRODUCT_CONTEXT.questionBankExamId];

  return new MemoryRepository(input.username, passwordHash, seedQuestions, questionBankExamIds);
}

function createSeedQuestions(input: CreateMemoryRepositoryInput): RepositorySeedQuestion[] {
  const questionBanks = input.questionBanks ?? [{
    examId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
    questions: input.questions ?? [],
  }];

  return questionBanks.flatMap((questionBank, questionBankIndex) => {
    const classifications = buildHeuristicClassification(questionBank.questions);
    const questionIdOffset = questionBankIndex === 0 ? 0 : questionBankIndex * ADDITIONAL_BANK_QUESTION_ID_OFFSET;
    return questionBank.questions.map<RepositorySeedQuestion>((question) => {
      const classification = classifications.find((item) => item.questionNumber === question.questionNumber);
      if (!classification) {
        throw new Error(`Missing classification for question ${question.questionNumber}`);
      }
      return {
        question,
        classification,
        questionBankExamId: questionBank.examId,
        questionId: question.questionNumber + questionIdOffset,
      };
    });
  });
}

class MemoryRepository implements StudyRepository {
  private readonly user: AppUser;
  private readonly questions = new Map<number, StudyQuestion>();
  private readonly questionStates = new Map<string, QuestionState>();
  private readonly practiceSessions = new Map<number, PracticeSession>();
  private readonly practiceSessionOwners = new Map<number, number>();
  private readonly questionBankDatabaseIdsByExamId = new Map<number, number>();
  private readonly examSessions = new Map<number, InternalExamSession>();
  private readonly notes: QuestionInteraction[] = [];
  private readonly feedback: QuestionInteraction[] = [];
  private readonly comments: QuestionInteraction[] = [];
  private readonly answerRecords: InternalAnswerRecord[] = [];
  private readonly wrongReasonRecords: InternalWrongReasonRecord[] = [];
  private profileSettings = createDefaultUserProfileSettings();
  private studyPlan: StudyPlan | null = null;
  private studyPlanUserId: number | null = null;
  private studyPlanQuestionBankExamId: number | null = null;
  private nextPracticeSessionId = 1;
  private nextExamSessionId = 1;
  private nextInteractionId = 1;
  private nextAnswerRecordId = 1;
  private nextWrongReasonRecordId = 1;

  constructor(
    username: string,
    private readonly passwordHash: string,
    seedQuestions: RepositorySeedQuestion[],
    questionBankExamIds: number[]
  ) {
    this.user = { id: DEFAULT_USER_ID, username };
    const assignedQuestionBankDatabaseIds = new Set<number>([STUDY_PLAN_CONSTANTS.DEFAULT_QUESTION_BANK_ID]);
    let nextQuestionBankDatabaseId = FIRST_MEMORY_QUESTION_BANK_DATABASE_ID;
    for (const questionBankExamId of new Set(questionBankExamIds)) {
      if (questionBankExamId === ACTIVE_PRODUCT_CONTEXT.questionBankExamId) {
        this.questionBankDatabaseIdsByExamId.set(questionBankExamId, STUDY_PLAN_CONSTANTS.DEFAULT_QUESTION_BANK_ID);
        continue;
      }
      while (assignedQuestionBankDatabaseIds.has(nextQuestionBankDatabaseId)) {
        nextQuestionBankDatabaseId += 1;
      }
      this.questionBankDatabaseIdsByExamId.set(questionBankExamId, nextQuestionBankDatabaseId);
      assignedQuestionBankDatabaseIds.add(nextQuestionBankDatabaseId);
      nextQuestionBankDatabaseId += 1;
    }

    for (const seedQuestion of seedQuestions) {
      const questionId = seedQuestion.questionId ?? seedQuestion.question.questionNumber;
      this.questions.set(questionId, {
        ...seedQuestion.question,
        id: questionId,
        questionBankExamId: seedQuestion.questionBankExamId ?? ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
        chapter: seedQuestion.classification.chapter,
        knowledgePoint: seedQuestion.classification.knowledgePoint,
        difficulty: seedQuestion.classification.difficulty,
        source: '章节题',
        tags: seedQuestion.classification.tags,
        state: this.getOrCreateState(DEFAULT_USER_ID, questionId),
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

  async getUserProfileSettings(_userId: number): Promise<UserProfileSettings> {
    return { ...this.profileSettings };
  }

  async upsertUserProfileSettings(_userId: number, input: UpsertUserProfileSettingsInput): Promise<UserProfileSettings> {
    this.profileSettings = {
      ...normalizeUserProfileSettingsInput(input),
      updatedAt: new Date().toISOString(),
    };
    return { ...this.profileSettings };
  }

  async getCategories(userId: number, scope: QuestionBankScope) {
    const questions = this.getQuestionsForUserInScope(userId, scope);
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
      chapters: [...chapterMap.values()].sort((leftChapter, rightChapter) => (
        compareCoursewareChapterNames(leftChapter.name, rightChapter.name)
      )).map((chapterStats) => ({
        name: chapterStats.name,
        questionCount: chapterStats.questionCount,
        answered: chapterStats.answered,
        correctRate: toRate(chapterStats.correct, chapterStats.answered)
      })),
      questionTypes: [...typeMap.entries()].map(([type, questionCount]) => ({ type, questionCount })),
      difficulties: [...difficultyMap.entries()].map(([difficulty, questionCount]) => ({ difficulty, questionCount }))
    };
  }

  async getLearningCenter(userId: number, scope: QuestionBankScope) {
    const questionSnapshots = this.getQuestionsForUserInScope(userId, scope).map(createLearningQuestionSnapshot);
    return buildLearningCenterResponse(questionSnapshots);
  }

  async searchQuestions(input: SearchQuestionsInput): Promise<StudyQuestion[]> {
    const offset = input.offset ?? 0;
    return this.applyQuestionFilters(this.getAllQuestionsForUser(input.userId), input)
      .slice(offset, offset + (input.limit ?? 100));
  }

  async getQuestion(userId: number, questionId: number, scope: QuestionBankScope): Promise<StudyQuestion | null> {
    const question = this.getQuestionForUser(userId, questionId);
    return question?.questionBankExamId === scope.questionBankExamId ? question : null;
  }

  async updateQuestion(input: UpdateQuestionInput): Promise<StudyQuestion> {
    const existingQuestion = this.questions.get(input.questionId);
    if (!existingQuestion) {
      throw new NotFoundError(`Question ${input.questionId} not found`);
    }

    const updatedQuestion: StudyQuestion = {
      ...existingQuestion,
      question: input.question ?? existingQuestion.question,
      questionHtml: input.questionHtml ?? existingQuestion.questionHtml,
      options: input.options
        ? input.options.map((option) => ({
            key: option.key.trim().toUpperCase(),
            text: option.text.trim(),
            html: option.html ?? option.text,
            isReference: option.isReference === true,
            images: [],
          }))
        : existingQuestion.options,
      referenceAnswer: input.referenceAnswer ?? existingQuestion.referenceAnswer,
      answerText: input.answerText ?? existingQuestion.answerText,
      answerHtml: input.answerHtml ?? existingQuestion.answerHtml,
      explanation: input.explanation ?? existingQuestion.explanation,
      explanationHtml: input.explanationHtml ?? existingQuestion.explanationHtml,
      answerConstraint: input.answerConstraint !== undefined ? input.answerConstraint : existingQuestion.answerConstraint,
      images: input.images ? normalizeQuestionImagesForStorage(input.images) : existingQuestion.images,
      chapter: input.chapter ?? existingQuestion.chapter,
      knowledgePoint: input.knowledgePoint ?? existingQuestion.knowledgePoint,
      difficulty: input.difficulty ?? existingQuestion.difficulty,
      source: input.source ?? existingQuestion.source,
      tags: input.tags ?? existingQuestion.tags
    };

    this.questions.set(input.questionId, updatedQuestion);
    return updatedQuestion;
  }

  async createPracticeSession(input: CreatePracticeInput): Promise<PracticeSession> {
    let selectedQuestions = this.getQuestionsForUserInScope(input.userId, input)
      .filter(isEligibleForScoredWorkflow);

    if (input.questionIds && input.questionIds.length > 0) {
      const explicitQuestionOrder = new Map(input.questionIds.map((questionId, index) => [questionId, index]));
      selectedQuestions = selectedQuestions
        .filter((question) => explicitQuestionOrder.has(question.id))
        .sort((leftQuestion, rightQuestion) => (
          (explicitQuestionOrder.get(leftQuestion.id) ?? 0) - (explicitQuestionOrder.get(rightQuestion.id) ?? 0)
        ));
    } else {
      if (input.questionId) {
        selectedQuestions = selectedQuestions.filter((question) => question.id === input.questionId);
      }
      if (input.questionNumber) {
        selectedQuestions = selectedQuestions.filter((question) => question.questionNumber === input.questionNumber);
      }
      if (input.mode === 'chapter' && input.chapter) {
        selectedQuestions = selectedQuestions.filter((question) => question.chapter === input.chapter);
      }
      selectedQuestions = this.applyQuestionFilters(selectedQuestions, input);
      if (input.mode === 'wrong') {
        selectedQuestions = selectedQuestions.filter((question) => question.state.wrongCount > 0);
      }
      if (input.mode === 'favorite') {
        selectedQuestions = selectedQuestions.filter((question) => question.state.isFavorite);
      }
      if (input.mode === 'knowledge' && input.knowledgePoint) {
        selectedQuestions = selectedQuestions.filter((question) => question.knowledgePoint === input.knowledgePoint);
      }
      if (input.mode === 'unattempted') {
        selectedQuestions = selectedQuestions.filter((question) => question.state.answeredCount === 0);
      }
      if (input.mode === 'highFrequency') {
        selectedQuestions = selectedQuestions.filter((question) => question.tags.includes('高频'));
      }
      if (input.mode === 'highFrequencyWrong') {
        selectedQuestions = selectedQuestions.filter((question) => question.tags.includes('高频') && question.state.wrongCount > 0);
      }
      if (input.mode === 'reviewDue') {
        selectedQuestions = selectedQuestions.filter((question) => isReviewDue(question.state));
      }
      if (input.mode === 'reviewSoon') {
        selectedQuestions = selectedQuestions.filter((question) => isReviewSoon(question.state));
      }
      if (input.mode === 'cramPack') {
        selectedQuestions = selectedQuestions
          .filter(isCramPackQuestion)
          .sort(compareCramPackPriority);
      }
      if (input.mode === 'repeat') {
        selectedQuestions = selectedQuestions.filter((question) => question.state.mastery !== '掌握');
      }
      if (input.type) {
        selectedQuestions = selectedQuestions.filter((question) => question.type === input.type);
      }
      if (input.difficulty) {
        selectedQuestions = selectedQuestions.filter((question) => question.difficulty === input.difficulty);
      }
      if (input.skipMastered) {
        selectedQuestions = selectedQuestions.filter((question) => question.state.mastery !== '掌握');
      }
      if (input.mode === 'sequential') {
        selectedQuestions = [...selectedQuestions].sort(compareSequentialPracticeQuestions);
      }
      if (input.mode === 'random' || input.mode === 'highFrequency' || input.mode === 'highFrequencyWrong' || input.mode === 'reviewDue' || input.mode === 'reviewSoon') {
        selectedQuestions = shuffleQuestions(selectedQuestions);
      }
    }

    const defaultLimit = input.mode === 'cramPack' ? PRACTICE_LIMITS.CRAM_PACK_MAX : selectedQuestions.length;
    const limit = input.limit ?? (input.mode === 'sequential' ? DEFAULT_LIMIT : defaultLimit);
    const questionIds = selectedQuestions.slice(0, limit).map((question) => question.id);
    const session: PracticeSession = {
      id: this.nextPracticeSessionId,
      mode: input.mode,
      questionIds,
      createdAt: new Date().toISOString()
    };
    this.nextPracticeSessionId += 1;
    this.practiceSessions.set(session.id, session);
    this.practiceSessionOwners.set(session.id, input.userId);

    return session;
  }

  async getPracticeSession(userId: number, sessionId: number, scope: QuestionBankScope): Promise<PracticeSession | null> {
    if (this.practiceSessionOwners.get(sessionId) !== userId) {
      return null;
    }
    const session = this.practiceSessions.get(sessionId);
    if (!session || session.questionIds.some((questionId) => (
      this.questions.get(questionId)?.questionBankExamId !== scope.questionBankExamId
    ))) {
      return null;
    }
    return session;
  }

  async getPracticeQuestions(userId: number, sessionId: number, scope: QuestionBankScope): Promise<StudyQuestion[]> {
    const session = await this.getPracticeSession(userId, sessionId, scope);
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
  } & QuestionBankScope): Promise<AnswerRecordResult> {
    const session = await this.getPracticeSession(input.userId, input.sessionId, input);
    if (!session || !session.questionIds.includes(input.questionId)) {
      throw new BadRequestError('Question is not part of this practice session');
    }

    return this.recordAnswer(input.userId, input.questionId, input.answers, input.elapsedSeconds, ANSWER_SOURCE_PRACTICE);
  }

  async resetPracticeProgress(userId: number, scope: QuestionBankScope): Promise<void> {
    const removedAnswerRecordIds = new Set<number>();
    for (let index = this.answerRecords.length - 1; index >= 0; index -= 1) {
      const answerRecord = this.answerRecords[index];
      if (
        answerRecord?.userId === userId
        && answerRecord.source === ANSWER_SOURCE_PRACTICE
        && this.questions.get(answerRecord.questionId)?.questionBankExamId === scope.questionBankExamId
      ) {
        removedAnswerRecordIds.add(answerRecord.id);
        this.answerRecords.splice(index, 1);
      }
    }
    for (let index = this.wrongReasonRecords.length - 1; index >= 0; index -= 1) {
      const reasonRecord = this.wrongReasonRecords[index];
      if (reasonRecord?.userId === userId && reasonRecord.attemptId !== null && removedAnswerRecordIds.has(reasonRecord.attemptId)) {
        this.wrongReasonRecords.splice(index, 1);
      }
    }
    for (const [sessionId, sessionUserId] of this.practiceSessionOwners) {
      if (sessionUserId !== userId) {
        continue;
      }
      const session = this.practiceSessions.get(sessionId);
      if (!session) {
        continue;
      }
      const retainedQuestionIds = session.questionIds.filter((questionId) => (
        this.questions.get(questionId)?.questionBankExamId !== scope.questionBankExamId
      ));
      if (retainedQuestionIds.length === session.questionIds.length) {
        continue;
      }
      if (retainedQuestionIds.length === 0) {
        this.practiceSessions.delete(sessionId);
        this.practiceSessionOwners.delete(sessionId);
        continue;
      }
      this.practiceSessions.set(sessionId, {
        ...session,
        questionIds: retainedQuestionIds,
      });
    }
    for (const [stateKey, state] of this.questionStates) {
      if (!stateKey.startsWith(`${userId}:`)) {
        continue;
      }
      const questionId = Number(stateKey.slice(stateKey.indexOf(':') + 1));
      if (this.questions.get(questionId)?.questionBankExamId !== scope.questionBankExamId) {
        continue;
      }
      Object.assign(state, {
        mastery: null,
        reviewLevel: 0,
        nextReviewAt: null,
        wrongCount: 0,
        correctCount: 0,
        answeredCount: 0,
        lastAnsweredAt: null,
      });
    }
    this.rebuildQuestionStatesFromAnswerHistory(userId, scope);
  }

  async updateQuestionState(input: {
    userId: number;
    questionId: number;
    questionBankExamId: number;
    isFavorite?: boolean;
    isImportant?: boolean;
    mastery?: MasteryState | null;
    reviewLevel?: number;
    nextReviewAt?: string | null;
  }): Promise<QuestionState> {
    if (this.questions.get(input.questionId)?.questionBankExamId !== input.questionBankExamId) {
      throw new NotFoundError('题目不存在');
    }

    const state = this.getOrCreateState(input.userId, input.questionId);
    if (typeof input.isFavorite === 'boolean') {
      state.isFavorite = input.isFavorite;
    }
    if (typeof input.isImportant === 'boolean') {
      state.isImportant = input.isImportant;
    }
    if (input.mastery !== undefined) {
      Object.assign(state, resolveReviewStateForManualMastery(state, input.mastery));
    }
    if (input.reviewLevel !== undefined) {
      state.reviewLevel = input.reviewLevel;
    }
    if (input.nextReviewAt !== undefined) {
      state.nextReviewAt = input.nextReviewAt;
    }
    return state;
  }

  async createExam(input: {
    userId: number;
    questionBankExamId: number;
    questionCount: number;
    durationMinutes: number;
    questionTypes?: string[];
    questionTypePoints?: Record<string, number>;
  }): Promise<ExamSession> {
    const questionTypes = normalizeExamQuestionTypes(input.questionTypes);
    const questionTypePoints = normalizeExamQuestionTypePoints(input.questionTypePoints);
    const questionTypeSet = new Set(questionTypes);
    const selectableQuestions = this.getQuestionsForUserInScope(input.userId, input)
      .filter(isEligibleForScoredWorkflow)
      .filter((question) => questionTypes.length === 0 || questionTypeSet.has(question.type));
    if (selectableQuestions.length === 0) {
      throw new BadRequestError('当前题型范围没有可用题目');
    }
    const questionIds = shuffleQuestions(selectableQuestions)
      .slice(0, input.questionCount)
      .map((question) => question.id);
    const examSession: InternalExamSession = {
      id: this.nextExamSessionId,
      userId: input.userId,
      questionBankExamId: input.questionBankExamId,
      questionIds,
      questionTypes,
      questionTypePoints,
      durationMinutes: input.durationMinutes,
      startedAt: new Date().toISOString(),
      submittedAt: null,
      reports: null
    };
    this.nextExamSessionId += 1;
    this.examSessions.set(examSession.id, examSession);
    return examSession;
  }

  async getExamQuestions(userId: number, examId: number, scope: QuestionBankScope): Promise<StudyQuestion[]> {
    const examSession = this.examSessions.get(examId);
    if (!examSession || examSession.questionBankExamId !== scope.questionBankExamId) {
      return [];
    }

    return examSession.questionIds.map((questionId) => this.getQuestionForUser(userId, questionId)).filter(isStudyQuestion);
  }

  async submitExam(input: { userId: number; examId: number; questionBankExamId: number; answers: ExamAnswerInput[] }): Promise<ExamReport> {
    const examSession = this.examSessions.get(input.examId);
    if (!examSession || examSession.questionBankExamId !== input.questionBankExamId) {
      throw new NotFoundError('Exam not found');
    }
    if (examSession.submittedAt) {
      throw new ConflictError('Exam already submitted');
    }

    let correctCount = 0;
    let elapsedSeconds = 0;
    const wrongQuestionIds: number[] = [];
    const answerScoreItems: Array<{ questionType: string; isCorrect: boolean }> = [];

    for (const questionId of examSession.questionIds) {
      const answer = input.answers.find((item) => item.questionId === questionId);
      const answerResult = await this.recordAnswer(input.userId, questionId, answer?.answers ?? [], answer?.elapsedSeconds ?? 0, ANSWER_SOURCE_EXAM);
      elapsedSeconds += answer?.elapsedSeconds ?? 0;
      answerScoreItems.push({
        questionType: answerResult.question.type,
        isCorrect: answerResult.result.isCorrect,
      });
      if (answerResult.result.isCorrect) {
        correctCount += 1;
      } else {
        wrongQuestionIds.push(questionId);
      }
    }

    examSession.submittedAt = new Date().toISOString();
    const reportBase: Omit<ExamReport, 'rank' | 'totalAttempts' | 'percentile'> = {
      examId: examSession.id,
      totalQuestions: examSession.questionIds.length,
      correctCount,
      score: calculateWeightedExamScore(answerScoreItems, examSession.questionTypePoints),
      elapsedSeconds,
      wrongQuestionIds
    };
    examSession.reports = {
      ...reportBase,
      ...createDefaultExamRanking(),
    };
    Object.assign(
      examSession.reports,
      this.buildExamRanking(input.userId, input.questionBankExamId, reportBase.score, reportBase.elapsedSeconds)
    );

    return examSession.reports;
  }

  async getStats(userId: number, scope: QuestionBankScope): Promise<StudyStats> {
    const questions = this.getQuestionsForUserInScope(userId, scope);
    const scopedQuestionIds = new Set(questions.map((question) => question.id));
    const userAnswerRecords: InternalAnswerRecord[] = [];
    const answeredQuestionIds = new Set<number>();
    const todayKey = new Date().toISOString().slice(0, 10);
    let correctCount = 0;
    let todayAnswered = 0;
    let elapsedTotal = 0;

    for (const answerRecord of this.answerRecords) {
      if (answerRecord.userId !== userId || !scopedQuestionIds.has(answerRecord.questionId)) {
        continue;
      }
      userAnswerRecords.push(answerRecord);
      answeredQuestionIds.add(answerRecord.questionId);
      if (answerRecord.isCorrect) {
        correctCount += 1;
      }
      if (answerRecord.answeredAt.toISOString().slice(0, 10) === todayKey) {
        todayAnswered += 1;
      }
      elapsedTotal += answerRecord.elapsedSeconds;
    }

    const totalAnswered = userAnswerRecords.length;
    const historicalWrongAnswerCount = totalAnswered - correctCount;
    const answeredQuestionCount = answeredQuestionIds.size;
    const unresolvedWrongCount = questions.filter((question) => question.state.wrongCount > 0).length;
    const favoriteCount = questions.filter((question) => question.state.isFavorite).length;
    const examTrend = this.buildExamTrend(userId, scope.questionBankExamId);

    return {
      totalAnswered,
      answeredQuestionCount,
      correctAnswerCount: correctCount,
      historicalWrongAnswerCount,
      unresolvedWrongCount,
      correctRate: toRate(correctCount, totalAnswered),
      wrongCount: unresolvedWrongCount,
      favoriteCount,
      todayAnswered,
      averageElapsedSeconds: totalAnswered === 0 ? 0 : Math.round(elapsedTotal / totalAnswered),
      dailyAnswerTrend: buildDailyAnswerTrend(userAnswerRecords, DAILY_ANSWER_TREND_DAYS),
      chapterAccuracy: this.buildChapterAccuracy(userId, scopedQuestionIds),
      knowledgePointMastery: this.buildKnowledgePointMastery(questions),
      weakKnowledgePoints: this.buildWeakKnowledgePoints(userId, scopedQuestionIds),
      weakTrainingRecommendations: this.buildWeakTrainingRecommendations(userId, questions, scopedQuestionIds),
      examTrend,
      examRankingSummary: buildExamRankingSummary(examTrend),
      highFrequencyWrongCount: questions.filter((question) => question.tags.includes('高频') && question.state.wrongCount > 0).length,
      streakDays: calculateStreakDays(userAnswerRecords.map((record) => record.answeredAt)),
      progressPercent: toRate(answeredQuestionCount, questions.length)
    };
  }

  async upsertStudyPlan(userId: number, input: UpsertStudyPlanInput, scope: QuestionBankScope): Promise<StudyPlan> {
    const scopedQuestionBankId = this.questionBankDatabaseIdsByExamId.get(scope.questionBankExamId);
    if (scopedQuestionBankId === undefined) {
      throw new BadRequestError(QUESTION_BANK_NOT_FOUND_ERROR_MESSAGE);
    }
    if (input.questionBankId !== undefined && input.questionBankId !== scopedQuestionBankId) {
      throw new BadRequestError(STUDY_PLAN_QUESTION_BANK_MISMATCH_ERROR_MESSAGE);
    }
    const totalQuestions = input.totalQuestions ?? this.getQuestionsForUserInScope(userId, scope).length;
    const examName = input.examName?.trim() || STUDY_PLAN_CONSTANTS.DEFAULT_EXAM_NAME;
    const dailyMinutesWeekday = input.dailyMinutesWeekday ?? STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKDAY;
    const dailyMinutesWeekend = input.dailyMinutesWeekend ?? STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKEND;
    const baseLevel = parseStudyBaseLevel(input.baseLevel);
    const planIntensity = parseStudyPlanIntensity(input.planIntensity);
    const secondRound = input.secondRound ?? false;
    const mockExamEnabled = input.mockExamEnabled ?? true;
    const generatedPlan = buildGeneratedStudyPlanPreview({
      examDate: input.examDate,
      totalQuestions,
      dailyMinutesWeekday,
      dailyMinutesWeekend,
      baseLevel,
      planIntensity,
      secondRound,
      mockExamEnabled,
    });

    this.studyPlan = {
      examName,
      questionBankId: scopedQuestionBankId,
      examDate: input.examDate,
      dailyGoal: input.dailyGoal ?? generatedPlan.dailyNewQuestions + generatedPlan.dailyReviewQuestions + generatedPlan.dailyWrongQuestions,
      targetScore: input.targetScore ?? STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE,
      reminderTime: input.reminderTime ?? null,
      totalQuestions,
      dailyMinutesWeekday,
      dailyMinutesWeekend,
      baseLevel,
      planIntensity,
      secondRound,
      mockExamEnabled,
      generatedPlan,
      updatedAt: new Date().toISOString()
    };
    this.studyPlanUserId = userId;
    this.studyPlanQuestionBankExamId = scope.questionBankExamId;
    return this.studyPlan;
  }

  async getStudyPlan(userId: number, scope: QuestionBankScope): Promise<StudyPlan | null> {
    if (this.studyPlanUserId !== userId || this.studyPlanQuestionBankExamId !== scope.questionBankExamId) {
      return null;
    }
    return this.studyPlan;
  }

  async getTodayStudyTask(userId: number, scope: QuestionBankScope): Promise<TodayStudyTask> {
    const questions = this.getQuestionsForUserInScope(userId, scope);
    const plan = await this.getStudyPlan(userId, scope) ?? createDefaultStudyPlan(questions.length);
    const scopedQuestionIds = new Set(questions.map((question) => question.id));
    const remainingDays = calculateRemainingDays(plan.examDate);
    const todayDueCount = questions.filter((question) => isReviewDue(question.state)).length;
    const soonForgetCount = questions.filter((question) => isReviewSoon(question.state)).length;
    const unattemptedCount = questions.filter((question) => question.state.answeredCount === 0).length;
    const wrongCount = questions.filter((question) => question.state.wrongCount > 0).length;
    const highFrequencyCount = questions.filter((question) => question.tags.includes('高频')).length;
    const highFrequencyWrongCount = questions.filter((question) => question.tags.includes('高频') && question.state.wrongCount > 0).length;
    const highFrequencyWrongStreakCount = questions.filter((question) => question.tags.includes('高频') && question.state.wrongCount >= 3).length;
    const cramPackCount = Math.min(questions.filter(isCramPackQuestion).length, plan.totalQuestions);
    const examCount = [...this.examSessions.values()]
      .filter((examSession) => examSession.userId === userId && examSession.questionBankExamId === scope.questionBankExamId && examSession.submittedAt)
      .length;
    const todayKey = createRelativeDateKey(0);
    const todayExamCount = [...this.examSessions.values()]
      .filter((examSession) => examSession.userId === userId && examSession.questionBankExamId === scope.questionBankExamId && examSession.submittedAt?.slice(0, 10) === todayKey)
      .length;
    const latestExamSession = [...this.examSessions.values()]
      .filter((examSession) => examSession.userId === userId && examSession.questionBankExamId === scope.questionBankExamId && examSession.submittedAt && examSession.reports)
      .sort((leftExam, rightExam) => Date.parse(rightExam.submittedAt ?? '') - Date.parse(leftExam.submittedAt ?? ''))
      .at(0);
    const latestExamScore = latestExamSession?.reports?.score ?? null;
    const submittedExamScores = [...this.examSessions.values()]
      .filter((examSession) => examSession.userId === userId && examSession.questionBankExamId === scope.questionBankExamId && examSession.submittedAt && examSession.reports)
      .map((examSession) => examSession.reports?.score ?? 0);
    const averageExamScore = submittedExamScores.length > 0
      ? Math.round(submittedExamScores.reduce((sum, score) => sum + score, 0) / submittedExamScores.length)
      : null;
    const daysSinceLastExam = latestExamSession?.submittedAt ? calculateDaysSinceDateKey(latestExamSession.submittedAt.slice(0, 10)) : null;
    const yesterdayKey = createRelativeDateKey(1);
    const dailyProgressByDate = this.buildRecentAnswerProgress(userId, [todayKey, yesterdayKey], scopedQuestionIds);
    const todayAnsweredCount = dailyProgressByDate.get(todayKey) ?? 0;
    const yesterdayAnsweredCount = dailyProgressByDate.get(yesterdayKey) ?? 0;
    const catchUpYesterdayAnsweredCount = isPlanActiveBeforeToday(plan.updatedAt) ? yesterdayAnsweredCount : plan.dailyGoal;
    const catchUpPlan = buildStudyCatchUpPlan({
      dailyQuestionGoal: plan.dailyGoal,
      remainingDays,
      todayDueCount,
      yesterdayAnsweredCount: catchUpYesterdayAnsweredCount,
      unattemptedCount,
      highFrequencyWrongCount,
      sourceDate: yesterdayKey,
      isTodayWeekend: isWeekend(new Date()),
    });
    const studyLoopInput = {
      dailyQuestionGoal: plan.dailyGoal,
      targetScore: plan.targetScore,
      remainingDays,
      unattemptedCount,
      wrongCount,
      todayDueCount,
      highFrequencyCount,
      highFrequencyWrongCount,
      cramPackCount,
      examCount,
      todayExamCount,
    };
    const sprintPlan = buildStudySprintPlan(studyLoopInput);
    const forgettingReminderPlan = buildForgettingReminderPlan({
      todayDueCount,
      soonForgetCount,
      highFrequencyWrongStreakCount,
      daysSinceLastExam,
      latestExamScore,
      targetScore: plan.targetScore,
    });
    const dailyTasks = buildDailyTaskItems({
      ...studyLoopInput,
      taskDate: todayKey,
      generatedDailyNewQuestionGoal: plan.generatedPlan.dailyNewQuestions,
      mockExamEveryDays: plan.generatedPlan.mockExamEveryDays,
      daysSinceLastExam,
      todayAnsweredCount,
      sprintPlan,
      catchUpPlan,
    });
    const stats = await this.getStats(userId, scope);
    const historicalWrongQuestionIds = new Set(
      this.answerRecords
        .filter((record) => record.userId === userId && scopedQuestionIds.has(record.questionId) && !record.isCorrect)
        .map((record) => record.questionId)
    );
    const masteredWrongQuestionCount = questions.filter((question) => (
      historicalWrongQuestionIds.has(question.id)
      && question.state.mastery === '掌握'
      && question.state.wrongCount === 0
    )).length;
    const goalInsights = buildStudyGoalInsights({
      plan,
      stats,
      remainingDays,
      todayDueCount,
      todayAnsweredCount,
      yesterdayAnsweredCount,
      unattemptedCount,
      highFrequencyWrongCount,
      historicalWrongQuestionCount: historicalWrongQuestionIds.size,
      masteredWrongQuestionCount,
      examCount,
      latestExamScore,
      averageExamScore,
      dailyTasks,
      sprintPlan,
      catchUpPlan,
    });

    return {
      examName: plan.examName,
      targetScore: plan.targetScore,
      dailyQuestionGoal: plan.dailyGoal,
      remainingDays,
      isSprintMode: sprintPlan.isActive,
      ...goalInsights,
      todayDueCount,
      todayAnsweredCount,
      yesterdayAnsweredCount,
      unattemptedCount,
      wrongCount,
      highFrequencyCount,
      highFrequencyWrongCount,
      cramPackCount,
      examCount,
      todayExamCount,
      dailyTasks,
      sprintPlan,
      forgettingReminderPlan,
      catchUpPlan,
      loopSteps: buildStudyLoopSteps(studyLoopInput),
      phases: buildStudyPhases(remainingDays, unattemptedCount, wrongCount, todayDueCount, examCount, sprintPlan, catchUpPlan),
      summary: sprintPlan.isActive
        ? `${sprintPlan.summary}${catchUpPlan.missedQuestionCount > 0 ? ` ${catchUpPlan.summary}` : ''}`
        : `距离考试 ${remainingDays} 天，目标 ${plan.targetScore} 分，每日新题目标 ${plan.dailyGoal} 题，今日待复习 ${todayDueCount} 题，必背包 ${cramPackCount} 题。${catchUpPlan.missedQuestionCount > 0 ? ` ${catchUpPlan.summary}` : ''}`
    };
  }

  async getTodayReviewPlan(input: GetTodayReviewPlanInput): Promise<TodayReviewPlan> {
    const questions = this.getQuestionsForUserInScope(input.userId, input);
    const plan = await this.getStudyPlan(input.userId, input) ?? createDefaultStudyPlan(questions.length);
    const remainingDays = calculateRemainingDays(plan.examDate);
    return buildTodayReviewPlan({
      plan,
      remainingDays,
      candidates: this.buildReviewPlanCandidates(input.userId, questions),
      intensity: input.intensity,
      mode: input.mode,
    });
  }

  async addQuestionNote(input: { userId: number; questionId: number; content: string }): Promise<QuestionInteraction> {
    return this.addInteraction(this.notes, input);
  }

  async addQuestionFeedback(input: { userId: number; questionId: number; content: string }): Promise<QuestionInteraction> {
    return this.addInteraction(this.feedback, input);
  }

  async addQuestionComment(input: { userId: number; questionId: number; content: string }): Promise<QuestionInteraction> {
    return this.addInteraction(this.comments, input);
  }

  async getQuestionInteractions(userId: number, questionId: number): Promise<QuestionInteractions> {
    return {
      notes: this.notes.filter((item) => item.userId === userId && item.questionId === questionId),
      feedback: this.feedback.filter((item) => item.userId === userId && item.questionId === questionId),
      comments: this.comments.filter((item) => item.userId === userId && item.questionId === questionId)
    };
  }

  async getWrongBookSummary(userId: number, scope: QuestionBankScope): Promise<WrongBookSummary> {
    const todayKey = createLocalDateKey(new Date());
    const questionsById = new Map(this.getQuestionsForUserInScope(userId, scope).map((question) => [question.id, question]));
    const wrongQuestionCards = this.buildWrongBookCards(userId, scope);
    return createWrongBookSummary({
      totalWrongCount: wrongQuestionCards.length,
      todayWrongCount: wrongQuestionCards.filter((card) => card.lastWrongAt?.startsWith(todayKey)).length,
      repeatedWrongCount: wrongQuestionCards.filter((card) => card.wrongCount >= 2 || card.continuousWrongCount >= 2).length,
      dueReviewCount: wrongQuestionCards.filter((card) => {
        const question = questionsById.get(card.questionId);
        return Boolean(question && isWrongBookQuestionInCategory({
          category: 'dueReview',
          question,
          totalWrongCount: card.wrongCount,
          continuousCorrectCount: card.continuousCorrectCount,
          lastWrongAt: card.lastWrongAt,
          todayKey,
        }));
      }).length,
      masteredCount: wrongQuestionCards.filter((card) => {
        const question = questionsById.get(card.questionId);
        return Boolean(question && isWrongBookQuestionInCategory({
          category: 'mastered',
          question,
          totalWrongCount: card.wrongCount,
          continuousCorrectCount: card.continuousCorrectCount,
          lastWrongAt: card.lastWrongAt,
          todayKey,
        }));
      }).length,
      highFrequencyWrongCount: wrongQuestionCards.filter((card) => card.tags.includes('高频')).length,
    });
  }

  async listWrongBookQuestions(input: ListWrongBookQuestionsInput): Promise<WrongQuestionCard[]> {
    const category = input.category ?? 'all';
    const limit = normalizeWrongBookLimit(input.limit);
    const offset = normalizeWrongBookOffset(input.offset);
    const todayKey = createLocalDateKey(new Date());
    const questionsById = new Map(this.getQuestionsForUserInScope(input.userId, input).map((question) => [question.id, question]));
    return this.buildWrongBookCards(input.userId, input)
      .filter((card) => {
        const question = questionsById.get(card.questionId);
        return Boolean(question && isWrongBookQuestionInCategory({
          category,
          question,
          totalWrongCount: card.wrongCount,
          continuousCorrectCount: card.continuousCorrectCount,
          lastWrongAt: card.lastWrongAt,
          todayKey,
        }));
      })
      .slice(offset, offset + limit);
  }

  async getWrongBookQuestionDetail(
    userId: number,
    questionId: number,
    scope: QuestionBankScope
  ): Promise<WrongBookQuestionDetail | null> {
    const question = this.getQuestionForUser(userId, questionId);
    if (!question || question.questionBankExamId !== scope.questionBankExamId) {
      return null;
    }

    const card = this.buildWrongQuestionCard(userId, question);
    if (!card) {
      return null;
    }

    const referenceAnswer = normalizeReferenceAnswer(question.referenceAnswer, question.type);
    const attemptHistory: WrongAttemptHistory[] = this.getAnswerRecordsForQuestion(userId, questionId)
      .map((answerRecord) => ({
        attemptId: answerRecord.id,
        submittedAnswer: answerRecord.submittedAnswer,
        correctAnswer: referenceAnswer.values,
        isCorrect: answerRecord.isCorrect,
        durationSeconds: answerRecord.elapsedSeconds,
        source: answerRecord.source,
        createdAt: answerRecord.answeredAt.toISOString(),
      }));
    const reasonRecords = this.wrongReasonRecords
      .filter((record) => record.userId === userId && record.questionId === questionId)
      .sort((leftRecord, rightRecord) => rightRecord.createdAt.localeCompare(leftRecord.createdAt))
      .map(({ userId: _userId, ...record }) => record);

    return {
      ...card,
      question,
      attemptHistory,
      reasonRecords,
      recommendation: createWrongBookRecommendation(card.wrongStatus, card.nextReviewAt),
    };
  }

  async markWrongReason(input: MarkWrongReasonInput): Promise<WrongReasonRecord> {
    const question = this.getQuestionForUser(input.userId, input.questionId);
    if (!question || question.questionBankExamId !== input.questionBankExamId) {
      throw new NotFoundError('题目不存在');
    }

    const attemptId = input.attemptId ?? null;
    if (attemptId !== null) {
      const attemptExists = this.answerRecords.some((answerRecord) => (
        answerRecord.id === attemptId
        && answerRecord.userId === input.userId
        && answerRecord.questionId === input.questionId
      ));
      if (!attemptExists) {
        throw new BadRequestError('答题记录不存在');
      }
    }

    const record: InternalWrongReasonRecord = {
      id: this.nextWrongReasonRecordId,
      userId: input.userId,
      questionId: input.questionId,
      attemptId,
      reasonType: input.reasonType,
      reasonSource: 'USER_MARKED',
      createdAt: new Date().toISOString(),
    };
    this.nextWrongReasonRecordId += 1;
    this.wrongReasonRecords.unshift(record);
    const { userId: _userId, ...publicRecord } = record;
    return publicRecord;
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
      throw new NotFoundError(`Question ${questionId} not found`);
    }

    const referenceAnswer = normalizeReferenceAnswer(question.referenceAnswer, question.type);
    const result = judgeAnswer(question.type, referenceAnswer, answers);
    const state = this.getOrCreateState(userId, questionId);
    state.answeredCount += 1;
    state.lastAnsweredAt = new Date().toISOString();
    if (result.isCorrect) {
      state.correctCount += 1;
      state.wrongCount = 0;
    } else {
      state.wrongCount += 1;
    }

    const answeredAt = new Date();
    const answerRecord: InternalAnswerRecord = {
      id: this.nextAnswerRecordId,
      userId,
      questionId,
      submittedAnswer: result.submittedValues,
      isCorrect: result.isCorrect,
      elapsedSeconds,
      answeredAt,
      source
    };
    this.nextAnswerRecordId += 1;
    this.answerRecords.push(answerRecord);
    if (!result.isCorrect) {
      this.addInferredWrongReason(userId, question, answerRecord, result.referenceValues);
    }
    updateLearningState(
      state,
      this.answerRecords.filter((record) => record.userId === userId && record.questionId === questionId)
    );

    return {
      result,
      question: this.getQuestionForUser(userId, questionId)!,
      state
    };
  }

  private addInferredWrongReason(
    userId: number,
    question: StudyQuestion,
    answerRecord: InternalAnswerRecord,
    correctAnswers: string[]
  ): void {
    const priorWrongRecords = this.answerRecords.filter((record) => (
      record.id !== answerRecord.id
      && record.userId === userId
      && record.questionId === answerRecord.questionId
      && !record.isCorrect
    ));
    const repeatedSameWrongAnswer = priorWrongRecords.some((record) => (
      answersHaveSameValues(record.submittedAnswer, answerRecord.submittedAnswer)
    ));
    this.wrongReasonRecords.unshift({
      id: this.nextWrongReasonRecordId,
      userId,
      questionId: answerRecord.questionId,
      attemptId: answerRecord.id,
      reasonType: inferWrongReasonType({
        questionType: question.type,
        submittedAnswers: answerRecord.submittedAnswer,
        correctAnswers,
        elapsedSeconds: answerRecord.elapsedSeconds,
        repeatedSameWrongAnswer,
      }),
      reasonSource: 'SYSTEM_INFERRED',
      createdAt: answerRecord.answeredAt.toISOString(),
    });
    this.nextWrongReasonRecordId += 1;
  }

  private buildWrongBookCards(userId: number, scope: QuestionBankScope): WrongQuestionCard[] {
    return this.getQuestionsForUserInScope(userId, scope)
      .map((question) => this.buildWrongQuestionCard(userId, question))
      .filter((card): card is WrongQuestionCard => Boolean(card))
      .sort((leftCard, rightCard) => (
        rightCard.reviewPriority - leftCard.reviewPriority
        || Date.parse(rightCard.lastWrongAt ?? '') - Date.parse(leftCard.lastWrongAt ?? '')
        || leftCard.questionNumber - rightCard.questionNumber
      ));
  }

  private buildReviewPlanCandidates(userId: number, questions: StudyQuestion[]): ReviewPlanQuestionCandidate[] {
    return questions.map((question) => {
      const answerRecords = this.getAnswerRecordsForQuestion(userId, question.id);
      return {
        question,
        totalWrongCount: answerRecords.filter((record) => !record.isCorrect).length,
        lastWrongAt: answerRecords.find((record) => !record.isCorrect)?.answeredAt.toISOString() ?? null,
        lastCorrectAt: answerRecords.find((record) => record.isCorrect)?.answeredAt.toISOString() ?? null,
      };
    });
  }

  private buildWrongQuestionCard(userId: number, question: StudyQuestion): WrongQuestionCard | null {
    const answerRecords = this.getAnswerRecordsForQuestion(userId, question.id);
    const totalWrongCount = answerRecords.filter((record) => !record.isCorrect).length;
    if (totalWrongCount === 0) {
      return null;
    }

    const answerCorrectnessNewestFirst = answerRecords.map((record) => record.isCorrect);
    const continuousCorrectCount = countContinuousCorrectFromNewestFirst(answerCorrectnessNewestFirst);
    const lastWrongAt = answerRecords.find((record) => !record.isCorrect)?.answeredAt.toISOString() ?? null;
    const lastCorrectAt = answerRecords.find((record) => record.isCorrect)?.answeredAt.toISOString() ?? null;
    const wrongStatus = resolveWrongStatus({
      state: question.state,
      totalWrongCount,
      continuousCorrectCount,
    });
    return {
      questionId: question.id,
      questionNumber: question.questionNumber,
      stemSummary: createWrongQuestionStemSummary(question),
      questionType: question.type,
      chapterName: question.chapter,
      knowledgePointName: question.knowledgePoint,
      wrongCount: totalWrongCount,
      continuousWrongCount: question.state.wrongCount,
      continuousCorrectCount,
      masteryLevel: question.state.reviewLevel,
      wrongStatus,
      reviewPriority: resolveWrongReviewPriority(wrongStatus),
      nextReviewAt: question.state.nextReviewAt,
      lastWrongAt,
      lastCorrectAt,
      tags: question.tags,
    };
  }

  private getAnswerRecordsForQuestion(userId: number, questionId: number): InternalAnswerRecord[] {
    return this.answerRecords
      .filter((record) => record.userId === userId && record.questionId === questionId)
      .sort((leftRecord, rightRecord) => (
        rightRecord.answeredAt.getTime() - leftRecord.answeredAt.getTime()
        || rightRecord.id - leftRecord.id
      ));
  }

  private rebuildQuestionStatesFromAnswerHistory(userId: number, scope: QuestionBankScope): void {
    const answerRecordsByQuestion = new Map<number, InternalAnswerRecord[]>();
    for (const answerRecord of this.answerRecords.filter((record) => (
      record.userId === userId
      && this.questions.get(record.questionId)?.questionBankExamId === scope.questionBankExamId
    ))) {
      const questionAnswerRecords = answerRecordsByQuestion.get(answerRecord.questionId) ?? [];
      questionAnswerRecords.push(answerRecord);
      answerRecordsByQuestion.set(answerRecord.questionId, questionAnswerRecords);
    }

    for (const [questionId, questionAnswerRecords] of answerRecordsByQuestion) {
      const sortedQuestionAnswerRecords = [...questionAnswerRecords].sort((leftRecord, rightRecord) => (
        leftRecord.answeredAt.getTime() - rightRecord.answeredAt.getTime()
      ));
      const state = this.getOrCreateState(userId, questionId);
      const recentAnswerCorrectnessNewestFirst = sortedQuestionAnswerRecords
        .slice(-MASTERED_CORRECT_STREAK)
        .map((record) => record.isCorrect)
        .reverse();
      state.answeredCount = sortedQuestionAnswerRecords.length;
      state.correctCount = sortedQuestionAnswerRecords.filter((record) => record.isCorrect).length;
      state.wrongCount = countUnresolvedWrongRecords(sortedQuestionAnswerRecords);
      state.lastAnsweredAt = sortedQuestionAnswerRecords.at(-1)?.answeredAt.toISOString() ?? null;
      Object.assign(state, resolveReviewStateAfterAnswer({
        currentState: state,
        recentAnswerCorrectnessNewestFirst,
        masteredCorrectStreak: MASTERED_CORRECT_STREAK,
        importantWrongThreshold: IMPORTANT_WRONG_THRESHOLD,
      }));
    }
  }

  private getAllQuestionsForUser(userId: number): StudyQuestion[] {
    return [...this.questions.values()]
      .sort((left, right) => left.id - right.id)
      .map((question) => ({
        ...question,
        state: this.getOrCreateState(userId, question.id)
      }));
  }

  private getQuestionsForUserInScope(userId: number, scope: QuestionBankScope): StudyQuestion[] {
    return this.getAllQuestionsForUser(userId)
      .filter((question) => question.questionBankExamId === scope.questionBankExamId);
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
      isImportant: false,
      mastery: null,
      reviewLevel: 0,
      nextReviewAt: null,
      wrongCount: 0,
      correctCount: 0,
      answeredCount: 0,
      lastAnsweredAt: null
    };
    this.questionStates.set(stateKey, state);
    return state;
  }

  private buildChapterAccuracy(userId: number, scopedQuestionIds: ReadonlySet<number>): StudyStats['chapterAccuracy'] {
    const chapterStats = new Map<string, { answered: number; correct: number }>();

    for (const record of this.answerRecords.filter((item) => item.userId === userId && scopedQuestionIds.has(item.questionId))) {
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

  private buildWeakKnowledgePoints(userId: number, scopedQuestionIds: ReadonlySet<number>): StudyStats['weakKnowledgePoints'] {
    const knowledgeStats = new Map<string, { wrongCount: number; answered: number }>();

    for (const record of this.answerRecords.filter((item) => item.userId === userId && scopedQuestionIds.has(item.questionId))) {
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

  private buildWeakTrainingRecommendations(
    userId: number,
    questions: StudyQuestion[],
    scopedQuestionIds: ReadonlySet<number>
  ): StudyStats['weakTrainingRecommendations'] {
    const sourceStats = [
      ...this.buildWeakTrainingSourceStats(userId, 'chapter', scopedQuestionIds),
      ...this.buildWeakTrainingSourceStats(userId, 'type', scopedQuestionIds),
      ...this.buildWeakTrainingSourceStats(userId, 'knowledgePoint', scopedQuestionIds),
    ];
    const unresolvedWrongQuestions = questions.filter((question) => question.state.wrongCount > 0);
    sourceStats.push({
      kind: 'wrongReview',
      target: '错题本',
      answeredCount: unresolvedWrongQuestions.reduce((sum, question) => sum + question.state.answeredCount, 0),
      correctCount: 0,
      wrongCount: unresolvedWrongQuestions.reduce((sum, question) => sum + question.state.wrongCount, 0),
      wrongQuestionCount: unresolvedWrongQuestions.length,
    });

    return buildWeakTrainingRecommendations(sourceStats);
  }

  private buildWeakTrainingSourceStats(
    userId: number,
    kind: Exclude<WeakTrainingSourceStats['kind'], 'wrongReview'>,
    scopedQuestionIds: ReadonlySet<number>
  ): WeakTrainingSourceStats[] {
    const sourceStatsByTarget = new Map<string, WeakTrainingSourceStats>();

    for (const record of this.answerRecords.filter((item) => item.userId === userId && scopedQuestionIds.has(item.questionId))) {
      const question = this.questions.get(record.questionId);
      if (!question) {
        continue;
      }
      const target = getWeakTrainingTarget(question, kind);
      const sourceStats = sourceStatsByTarget.get(target) ?? {
        kind,
        target,
        answeredCount: 0,
        correctCount: 0,
        wrongCount: 0,
        wrongQuestionCount: 0,
      };
      sourceStats.answeredCount += 1;
      if (record.isCorrect) {
        sourceStats.correctCount += 1;
      } else {
        sourceStats.wrongCount += 1;
      }
      sourceStatsByTarget.set(target, sourceStats);
    }

    const wrongQuestionIdsByTarget = new Map<string, Set<number>>();
    for (const record of this.answerRecords.filter((item) => (
      item.userId === userId && scopedQuestionIds.has(item.questionId) && !item.isCorrect
    ))) {
      const question = this.questions.get(record.questionId);
      if (!question) {
        continue;
      }
      const target = getWeakTrainingTarget(question, kind);
      const questionIds = wrongQuestionIdsByTarget.get(target) ?? new Set<number>();
      questionIds.add(record.questionId);
      wrongQuestionIdsByTarget.set(target, questionIds);
    }

    return [...sourceStatsByTarget.values()].map((sourceStats) => ({
      ...sourceStats,
      wrongQuestionCount: wrongQuestionIdsByTarget.get(sourceStats.target)?.size ?? 0,
    }));
  }

  private buildKnowledgePointMastery(questions: StudyQuestion[]): StudyStats['knowledgePointMastery'] {
    const knowledgeStats = new Map<string, {
      totalCount: number;
      answeredQuestionCount: number;
      answeredCount: number;
      correctCount: number;
      masteredCount: number;
      weakCount: number;
    }>();

    for (const question of questions) {
      const stats = knowledgeStats.get(question.knowledgePoint) ?? {
        totalCount: 0,
        answeredQuestionCount: 0,
        answeredCount: 0,
        correctCount: 0,
        masteredCount: 0,
        weakCount: 0,
      };
      stats.totalCount += 1;
      if (question.state.answeredCount > 0) {
        stats.answeredQuestionCount += 1;
      }
      stats.answeredCount += question.state.answeredCount;
      stats.correctCount += question.state.correctCount;
      if (question.state.mastery === '掌握') {
        stats.masteredCount += 1;
      }
      if (question.state.wrongCount > 0 || question.state.mastery === '不会') {
        stats.weakCount += 1;
      }
      knowledgeStats.set(question.knowledgePoint, stats);
    }

    return [...knowledgeStats.entries()]
      .sort((left, right) => right[1].weakCount - left[1].weakCount || right[1].answeredQuestionCount - left[1].answeredQuestionCount || left[0].localeCompare(right[0]))
      .slice(0, KNOWLEDGE_MASTERY_LIMIT)
      .map(([knowledgePoint, stats]) => ({
        knowledgePoint,
        totalCount: stats.totalCount,
        answeredQuestionCount: stats.answeredQuestionCount,
        answeredCount: stats.answeredCount,
        correctRate: toRate(stats.correctCount, stats.answeredCount),
        masteryRate: toRate(stats.masteredCount, stats.totalCount),
        masteredCount: stats.masteredCount,
        weakCount: stats.weakCount,
      }));
  }

  private buildExamTrend(userId: number, questionBankExamId: number): StudyStats['examTrend'] {
    const submittedExamSessions = [...this.examSessions.values()]
      .filter((examSession) => (
        examSession.userId === userId
        && examSession.questionBankExamId === questionBankExamId
        && examSession.reports
        && examSession.submittedAt
      ))
      .sort((leftExam, rightExam) => Date.parse(leftExam.submittedAt ?? '') - Date.parse(rightExam.submittedAt ?? ''));

    return submittedExamSessions.map((examSession) => {
      const examReport = examSession.reports!;
      return {
        examId: examSession.id,
        score: examReport.score,
        elapsedSeconds: examReport.elapsedSeconds,
        ...calculateExamTrendRanking(examReport, submittedExamSessions.map((item) => item.reports!).filter(isExamReport)),
        submittedAt: examSession.submittedAt ?? '',
      };
    });
  }

  private buildRecentAnswerProgress(
    userId: number,
    dateKeys: string[],
    scopedQuestionIds: ReadonlySet<number>
  ): Map<string, number> {
    const dateKeySet = new Set(dateKeys);
    const progressByDate = new Map<string, number>();
    for (const answerRecord of this.answerRecords) {
      if (answerRecord.userId !== userId || !scopedQuestionIds.has(answerRecord.questionId)) {
        continue;
      }
      const dateKey = formatDateKey(answerRecord.answeredAt);
      if (!dateKeySet.has(dateKey)) {
        continue;
      }
      progressByDate.set(dateKey, (progressByDate.get(dateKey) ?? 0) + 1);
    }
    return progressByDate;
  }

  private buildExamRanking(
    userId: number,
    questionBankExamId: number,
    score: number,
    elapsedSeconds: number
  ): Pick<ExamReport, 'rank' | 'totalAttempts' | 'percentile'> {
    const submittedExamSessions = [...this.examSessions.values()]
      .filter((examSession) => (
        examSession.userId === userId
        && examSession.questionBankExamId === questionBankExamId
        && examSession.submittedAt
        && examSession.reports
      ));
    const totalAttempts = submittedExamSessions.length;
    if (totalAttempts === 0) {
      return createDefaultExamRanking();
    }

    const betterAttempts = submittedExamSessions.filter((examSession) => {
      const examReport = examSession.reports;
      return Boolean(
        examReport
        && (
          examReport.score > score
          || (examReport.score === score && examReport.elapsedSeconds > 0 && examReport.elapsedSeconds < elapsedSeconds)
        )
      );
    }).length;
    const rank = Math.min(totalAttempts, betterAttempts + 1);
    return {
      rank,
      totalAttempts,
      percentile: Math.round(((totalAttempts - rank + 1) / totalAttempts) * 100),
    };
  }

  private applyQuestionFilters<T extends StudyQuestion>(questions: T[], input: SearchQuestionsInput | CreatePracticeInput): T[] {
    let filteredQuestions = questions;
    if ('questionId' in input && input.questionId) {
      filteredQuestions = filteredQuestions.filter((question) => question.id === input.questionId);
    }
    if ('questionNumber' in input && input.questionNumber) {
      filteredQuestions = filteredQuestions.filter((question) => question.questionNumber === input.questionNumber);
    }
    filteredQuestions = filteredQuestions.filter((question) => question.questionBankExamId === input.questionBankExamId);
    if (input.chapter) {
      filteredQuestions = filteredQuestions.filter((question) => question.chapter === input.chapter);
    }
    if (input.knowledgePoint) {
      filteredQuestions = filteredQuestions.filter((question) => question.knowledgePoint === input.knowledgePoint);
    }
    if (input.type) {
      filteredQuestions = filteredQuestions.filter((question) => question.type === input.type);
    }
    if (input.difficulty) {
      filteredQuestions = filteredQuestions.filter((question) => question.difficulty === input.difficulty);
    }
    if ('source' in input && input.source) {
      filteredQuestions = filteredQuestions.filter((question) => question.source === input.source);
    }
    if (input.tag) {
      filteredQuestions = filteredQuestions.filter((question) => question.tags.includes(input.tag!));
    }
    if (input.keyword) {
      const keyword = input.keyword.toLocaleLowerCase();
      filteredQuestions = filteredQuestions.filter((question) => [
        question.question,
        question.explanation,
        question.referenceAnswer,
        question.chapter,
        question.knowledgePoint,
        question.source,
        ...question.tags
      ].join(' ').toLocaleLowerCase().includes(keyword));
    }
    if ('scope' in input && input.scope) {
      if (input.scope === 'wrong') {
        filteredQuestions = filteredQuestions.filter((question) => question.state.wrongCount > 0);
      }
      if (input.scope === 'favorite') {
        filteredQuestions = filteredQuestions.filter((question) => question.state.isFavorite);
      }
      if (input.scope === 'unattempted') {
        filteredQuestions = filteredQuestions.filter((question) => question.state.answeredCount === 0);
      }
      if (input.scope === 'highFrequency') {
        filteredQuestions = filteredQuestions.filter((question) => question.tags.includes('高频'));
      }
      if (input.scope === 'highFrequencyWrong') {
        filteredQuestions = filteredQuestions.filter((question) => question.tags.includes('高频') && question.state.wrongCount > 0);
      }
      if (input.scope === 'reviewDue') {
        filteredQuestions = filteredQuestions.filter((question) => isReviewDue(question.state));
      }
      if (input.scope === 'reviewSoon') {
        filteredQuestions = filteredQuestions.filter((question) => isReviewSoon(question.state));
      }
      if (input.scope === 'cramPack') {
        filteredQuestions = filteredQuestions.filter(isCramPackQuestion).sort(compareCramPackPriority);
      }
    }
    return filteredQuestions;
  }

  private addInteraction(
    bucket: QuestionInteraction[],
    input: { userId: number; questionId: number; content: string }
  ): QuestionInteraction {
    const interaction = {
      id: this.nextInteractionId,
      questionId: input.questionId,
      userId: input.userId,
      content: input.content,
      createdAt: new Date().toISOString(),
    };
    this.nextInteractionId += 1;
    bucket.unshift(interaction);
    return interaction;
  }
}

function shuffleQuestions<T>(questions: T[]): T[] {
  return [...questions].sort(() => Math.random() - 0.5);
}

function compareSequentialPracticeQuestions(leftQuestion: StudyQuestion, rightQuestion: StudyQuestion): number {
  return comparePracticeQuestionTypes(leftQuestion.type, rightQuestion.type)
    || leftQuestion.questionNumber - rightQuestion.questionNumber;
}

function toRate(correctCount: number, totalCount: number): number {
  if (totalCount === 0) {
    return 0;
  }
  return Math.round((correctCount / totalCount) * 100);
}

function createDefaultExamRanking(): Pick<ExamReport, 'rank' | 'totalAttempts' | 'percentile'> {
  return {
    rank: 1,
    totalAttempts: 1,
    percentile: 100,
  };
}

function buildDailyAnswerTrend(answerRecords: InternalAnswerRecord[], dayCount: number): StudyStats['dailyAnswerTrend'] {
  const dailyStatsByDate = new Map<string, { answered: number; correct: number }>();
  for (const answerRecord of answerRecords) {
    const dateKey = formatDateKey(answerRecord.answeredAt);
    const dailyStats = dailyStatsByDate.get(dateKey) ?? { answered: 0, correct: 0 };
    dailyStats.answered += 1;
    if (answerRecord.isCorrect) {
      dailyStats.correct += 1;
    }
    dailyStatsByDate.set(dateKey, dailyStats);
  }

  return createRecentDateKeys(dayCount).map((date) => {
    const dailyStats = dailyStatsByDate.get(date) ?? { answered: 0, correct: 0 };
    return {
      date,
      answered: dailyStats.answered,
      correct: dailyStats.correct,
      correctRate: toRate(dailyStats.correct, dailyStats.answered),
    };
  });
}

function calculateExamTrendRanking(
  currentExamReport: ExamReport,
  examReports: ExamReport[]
): Pick<StudyStats['examTrend'][number], 'rank' | 'percentile'> {
  const totalAttempts = examReports.length;
  if (totalAttempts === 0) {
    return {
      rank: 0,
      percentile: 0,
    };
  }

  const betterAttempts = examReports.filter((examReport) => (
    examReport.score > currentExamReport.score
    || (
      examReport.score === currentExamReport.score
      && examReport.elapsedSeconds > 0
      && examReport.elapsedSeconds < currentExamReport.elapsedSeconds
    )
  )).length;
  const rank = Math.min(totalAttempts, betterAttempts + 1);
  return {
    rank,
    percentile: Math.round(((totalAttempts - rank + 1) / totalAttempts) * 100),
  };
}

function buildExamRankingSummary(examTrend: StudyStats['examTrend']): StudyStats['examRankingSummary'] {
  if (examTrend.length === 0) {
    return {
      totalAttempts: 0,
      latestRank: 0,
      latestPercentile: 0,
      bestScore: 0,
      averageScore: 0,
    };
  }

  const latestExam = examTrend.at(-1)!;
  const totalScore = examTrend.reduce((scoreSum, exam) => scoreSum + exam.score, 0);
  return {
    totalAttempts: examTrend.length,
    latestRank: latestExam.rank,
    latestPercentile: latestExam.percentile,
    bestScore: Math.max(...examTrend.map((exam) => exam.score)),
    averageScore: Math.round(totalScore / examTrend.length),
  };
}

function createRecentDateKeys(dayCount: number): string[] {
  const dateKeys: string[] = [];
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  for (let dayOffset = dayCount - 1; dayOffset >= 0; dayOffset -= 1) {
    const date = new Date(cursor);
    date.setDate(cursor.getDate() - dayOffset);
    dateKeys.push(formatDateKey(date));
  }
  return dateKeys;
}

function createRelativeDateKey(daysAgo: number): string {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - daysAgo);
  return formatDateKey(date);
}

function isWeekend(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}

function isPlanActiveBeforeToday(updatedAt: string): boolean {
  return formatDateKey(new Date(updatedAt)) < createRelativeDateKey(0);
}

function calculateDaysSinceDateKey(dateKey: string): number {
  const startDate = new Date(dateKey);
  const today = new Date(createRelativeDateKey(0));
  return Math.max(0, Math.floor((today.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000)));
}

function formatDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isReviewDue(state: QuestionState): boolean {
  return Boolean(state.nextReviewAt && Date.parse(state.nextReviewAt) <= Date.now());
}

function isReviewSoon(state: QuestionState): boolean {
  if (!state.nextReviewAt) {
    return false;
  }
  const nextReviewTime = Date.parse(state.nextReviewAt);
  const now = Date.now();
  return nextReviewTime > now && nextReviewTime <= now + 24 * 60 * 60 * 1000;
}

function isCramPackQuestion(question: StudyQuestion): boolean {
  return question.state.isImportant
    || question.state.wrongCount > 0
    || question.state.mastery === '不会'
    || question.state.mastery === '模糊'
    || question.tags.includes('高频')
    || isReviewDue(question.state);
}

function compareCramPackPriority(leftQuestion: StudyQuestion, rightQuestion: StudyQuestion): number {
  return cramPackPriority(rightQuestion) - cramPackPriority(leftQuestion);
}

function cramPackPriority(question: StudyQuestion): number {
  let priority = 0;
  if (isReviewDue(question.state)) {
    priority += 100;
  }
  if (question.state.isImportant) {
    priority += 80;
  }
  priority += question.state.wrongCount * 12;
  if (question.tags.includes('高频')) {
    priority += 30;
  }
  if (question.state.mastery === '不会') {
    priority += 25;
  }
  if (question.state.mastery === '模糊') {
    priority += 15;
  }
  return priority;
}

function updateLearningState(state: QuestionState, questionAnswerRecords: InternalAnswerRecord[]) {
  const recentAnswerCorrectnessNewestFirst = questionAnswerRecords
    .slice(-MASTERED_CORRECT_STREAK)
    .map((record) => record.isCorrect)
    .reverse();
  Object.assign(state, resolveReviewStateAfterAnswer({
    currentState: state,
    recentAnswerCorrectnessNewestFirst,
    masteredCorrectStreak: MASTERED_CORRECT_STREAK,
    importantWrongThreshold: IMPORTANT_WRONG_THRESHOLD,
  }));
}

function countUnresolvedWrongRecords(answerRecords: InternalAnswerRecord[]): number {
  let unresolvedWrongCount = 0;
  for (let index = answerRecords.length - 1; index >= 0; index -= 1) {
    const answerRecord = answerRecords[index];
    if (!answerRecord) {
      continue;
    }
    if (answerRecord.isCorrect) {
      break;
    }
    unresolvedWrongCount += 1;
  }
  return unresolvedWrongCount;
}

function calculateStreakDays(answeredDates: Date[]): number {
  const answeredDaySet = new Set(answeredDates.map(formatDateKey));
  let streakDays = 0;
  const cursor = new Date();
  while (answeredDaySet.has(formatDateKey(cursor))) {
    streakDays += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streakDays;
}

function isStudyQuestion(question: StudyQuestion | null): question is StudyQuestion {
  return question !== null;
}

function isEligibleForScoredWorkflow(question: StudyQuestion): boolean {
  return !question.tags.some((tag) => EXCLUDED_SCORED_QUESTION_TAGS.has(tag));
}

function createDefaultUserProfileSettings(): UserProfileSettings {
  return {
    displayName: '',
    bio: '',
    defaultPracticeMode: 'sequential',
    defaultPracticeRunMode: 'normal',
    defaultBatchSize: PRACTICE_LIMITS.DEFAULT_BATCH_SIZE,
    skipMasteredByDefault: false,
    autoAdvanceOnCorrect: false,
    revealAnswerOnWrong: true,
    dailyStudyMinutes: USER_PROFILE_CONSTANTS.DEFAULT_DAILY_STUDY_MINUTES,
    reviewTaskIntensity: 'standard',
    reviewStudyMode: 'answer',
    defaultExamQuestionCount: EXAM_CONSTANTS.DEFAULT_QUESTION_COUNT,
    defaultExamDurationMinutes: EXAM_CONSTANTS.DEFAULT_DURATION_MINUTES,
    enableDailyReminder: true,
    updatedAt: new Date().toISOString(),
  };
}

function normalizeUserProfileSettingsInput(input: UpsertUserProfileSettingsInput): UpsertUserProfileSettingsInput {
  return {
    displayName: input.displayName.trim().slice(0, USER_PROFILE_CONSTANTS.MAX_DISPLAY_NAME_LENGTH),
    bio: input.bio.trim().slice(0, USER_PROFILE_CONSTANTS.MAX_BIO_LENGTH),
    defaultPracticeMode: parseUserProfilePracticeMode(input.defaultPracticeMode),
    defaultPracticeRunMode: parsePracticeRunMode(input.defaultPracticeRunMode),
    defaultBatchSize: clampInteger(input.defaultBatchSize, 1, PRACTICE_LIMITS.MAX_ALLOWED, PRACTICE_LIMITS.DEFAULT_BATCH_SIZE),
    skipMasteredByDefault: input.skipMasteredByDefault,
    autoAdvanceOnCorrect: input.autoAdvanceOnCorrect,
    revealAnswerOnWrong: input.revealAnswerOnWrong,
    dailyStudyMinutes: clampInteger(input.dailyStudyMinutes, USER_PROFILE_CONSTANTS.MIN_DAILY_STUDY_MINUTES, USER_PROFILE_CONSTANTS.MAX_DAILY_STUDY_MINUTES, USER_PROFILE_CONSTANTS.DEFAULT_DAILY_STUDY_MINUTES),
    reviewTaskIntensity: parseReviewTaskIntensity(input.reviewTaskIntensity),
    reviewStudyMode: parseReviewStudyMode(input.reviewStudyMode),
    defaultExamQuestionCount: clampInteger(input.defaultExamQuestionCount, EXAM_CONSTANTS.MIN_QUESTION_COUNT, EXAM_CONSTANTS.MAX_QUESTION_COUNT, EXAM_CONSTANTS.DEFAULT_QUESTION_COUNT),
    defaultExamDurationMinutes: clampInteger(input.defaultExamDurationMinutes, 1, EXAM_CONSTANTS.MAX_DURATION_MINUTES, EXAM_CONSTANTS.DEFAULT_DURATION_MINUTES),
    enableDailyReminder: input.enableDailyReminder,
  };
}

function createDefaultStudyPlan(totalQuestions: number): StudyPlan {
  const examDate = createFutureLocalDateKey(STUDY_PLAN_CONSTANTS.DEFAULT_EXAM_DATE_OFFSET_DAYS);
  const generatedPlan = buildGeneratedStudyPlanPreview({
    examDate,
    totalQuestions,
    dailyMinutesWeekday: STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKDAY,
    dailyMinutesWeekend: STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKEND,
    baseLevel: 'zero',
    planIntensity: 'standard',
    secondRound: false,
    mockExamEnabled: true,
  });

  return {
    examName: STUDY_PLAN_CONSTANTS.DEFAULT_EXAM_NAME,
    questionBankId: STUDY_PLAN_CONSTANTS.DEFAULT_QUESTION_BANK_ID,
    examDate,
    dailyGoal: generatedPlan.dailyNewQuestions + generatedPlan.dailyReviewQuestions + generatedPlan.dailyWrongQuestions,
    targetScore: STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE,
    reminderTime: null,
    totalQuestions,
    dailyMinutesWeekday: STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKDAY,
    dailyMinutesWeekend: STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKEND,
    baseLevel: 'zero',
    planIntensity: 'standard',
    secondRound: false,
    mockExamEnabled: true,
    generatedPlan,
    updatedAt: new Date().toISOString(),
  };
}

function parseStudyBaseLevel(value: unknown): StudyBaseLevel {
  const baseLevel = String(value ?? '');
  return STUDY_BASE_LEVEL_VALUES.has(baseLevel as StudyBaseLevel) ? baseLevel as StudyBaseLevel : 'zero';
}

function parseStudyPlanIntensity(value: unknown): StudyPlanIntensity {
  const planIntensity = String(value ?? '');
  return STUDY_PLAN_INTENSITY_VALUES.has(planIntensity as StudyPlanIntensity) ? planIntensity as StudyPlanIntensity : 'standard';
}

function parseUserProfilePracticeMode(value: unknown): UserProfilePracticeMode {
  const practiceMode = String(value ?? '');
  return USER_PROFILE_PRACTICE_MODE_VALUES.has(practiceMode as UserProfilePracticeMode)
    ? practiceMode as UserProfilePracticeMode
    : 'sequential';
}

function parsePracticeRunMode(value: unknown): PracticeRunMode {
  const practiceRunMode = String(value ?? '');
  return PRACTICE_RUN_MODE_VALUES.has(practiceRunMode as PracticeRunMode) ? practiceRunMode as PracticeRunMode : 'normal';
}

function parseReviewTaskIntensity(value: unknown): ReviewTaskIntensity {
  const reviewTaskIntensity = String(value ?? '');
  return REVIEW_TASK_INTENSITY_VALUES.has(reviewTaskIntensity as ReviewTaskIntensity)
    ? reviewTaskIntensity as ReviewTaskIntensity
    : 'standard';
}

function parseReviewStudyMode(value: unknown): ReviewStudyMode {
  const reviewStudyMode = String(value ?? '');
  return REVIEW_STUDY_MODE_VALUES.has(reviewStudyMode as ReviewStudyMode) ? reviewStudyMode as ReviewStudyMode : 'answer';
}

function clampInteger(value: unknown, minimum: number, maximum: number, fallback: number): number {
  const numericValue = Number(value);
  if (!Number.isInteger(numericValue)) {
    return fallback;
  }
  return Math.min(maximum, Math.max(minimum, numericValue));
}

function getWeakTrainingTarget(
  question: StudyQuestion,
  kind: Exclude<WeakTrainingSourceStats['kind'], 'wrongReview'>
): string {
  if (kind === 'chapter') {
    return question.chapter;
  }
  if (kind === 'type') {
    return question.type;
  }
  return question.knowledgePoint;
}

function isExamReport(report: ExamReport | null): report is ExamReport {
  return report !== null;
}

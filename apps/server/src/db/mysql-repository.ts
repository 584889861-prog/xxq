import bcrypt from 'bcryptjs';
import { ACTIVE_PRODUCT_CONTEXT, COURSEWARE_CHAPTERS, PRACTICE_QUESTION_TYPE_ORDER } from '@xqq-study/shared';
import { type Pool, type PoolConnection, type ResultSetHeader } from 'mysql2/promise';
import { normalizeQuestionImagesForStorage } from '../core/question-bank.js';
import { BadRequestError, ConflictError, NotFoundError } from '../core/errors.js';
import { judgeAnswer, normalizeReferenceAnswer } from '../core/scoring.js';
import type { Question, QuestionImage, QuestionOption } from '../core/types.js';
import { EXAM_CONSTANTS, PRACTICE_LIMITS, STUDY_PLAN_CONSTANTS, USER_PROFILE_CONSTANTS } from '../constants.js';
import { createJsonCache } from '../infra/cache.js';
import {
  buildLearningCenterResponse,
  type LearningQuestionSnapshot,
} from '../learning-center/learning-center.js';
import { safeJsonParse } from '../utils/security-utils.js';
import {
  queryRows,
  executeBulkInsert,
  withTransaction,
  executeStatement,
} from './sql-utils.js';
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
  GetTodayReviewPlanInput,
  ListWrongBookQuestionsInput,
  MarkWrongReasonInput,
  MasteryState,
  TodayReviewPlan,
  PracticeSession,
  PracticeMode,
  PracticeRunMode,
  QuestionBankScope,
  ReviewStudyMode,
  ReviewTaskIntensity,
  QuestionInteraction,
  QuestionInteractions,
  QuestionState,
  SearchQuestionsInput,
  StudyBaseLevel,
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
  WrongReasonRecord,
  WrongReasonType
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
  createWrongBookRecommendation,
  createWrongBookSummary,
  createWrongQuestionStemSummary,
  inferWrongReasonType,
  normalizeWrongBookLimit,
  normalizeWrongBookOffset,
  resolveWrongReviewPriority,
  resolveWrongStatus,
} from './wrong-book.js';

type DbRow = Record<string, unknown>;
type DbExecutor = Pick<Pool, 'query' | 'execute'>;

interface ExamAnswerJudgement {
  questionId: number;
  questionType: Question['type'];
  submittedAnswers: string[];
  elapsedSeconds: number;
  result: ReturnType<typeof judgeAnswer>;
}

interface AnswerHistoryRow {
  questionId: number;
  isCorrect: boolean;
  answeredAt: Date;
}

const DEFAULT_LIMIT = 20;
const DEFAULT_SEARCH_LIMIT = 100;
const SLOW_QUERY_THRESHOLD_MS = 100;
const MASTERED_CORRECT_STREAK = 3;
const IMPORTANT_WRONG_THRESHOLD = 2;
const HIGH_FREQUENCY_TAG = '高频';
const ANSWER_SOURCE_PRACTICE = 'practice';
const ANSWER_SOURCE_EXAM = 'exam';
const STUDY_BASE_LEVEL_VALUES = new Set<StudyBaseLevel>(['zero', 'basic', 'review']);
const STUDY_PLAN_INTENSITY_VALUES = new Set<StudyPlanIntensity>(['light', 'standard', 'sprint']);
const USER_PROFILE_PRACTICE_MODE_VALUES = new Set<UserProfilePracticeMode>(['sequential', 'random', 'unattempted', 'cramPack', 'repeat']);
const PRACTICE_RUN_MODE_VALUES = new Set<PracticeRunMode>(['normal', 'memorize', 'speed']);
const REVIEW_TASK_INTENSITY_VALUES = new Set<ReviewTaskIntensity>(['quick', 'standard', 'complete']);
const REVIEW_STUDY_MODE_VALUES = new Set<ReviewStudyMode>(['answer', 'memorize', 'mixed']);
const USER_CACHE_TTL_MS = 30_000;
const DAILY_ANSWER_TREND_DAYS = 14;
const KNOWLEDGE_MASTERY_LIMIT = 12;
const WEAK_TRAINING_SOURCE_LIMIT = 8;
const COURSEWARE_CHAPTER_ORDER_PLACEHOLDERS = COURSEWARE_CHAPTERS.map(() => '?').join(', ');
const SQL_ASCENDING_QUESTION_ORDER = 'q.question_number ASC';
const SQL_SEQUENTIAL_PRACTICE_QUESTION_ORDER = createSequentialPracticeQuestionOrderSql('q.type', 'q.question_number');
const EXCLUDED_SCORED_QUESTION_TAGS = ['疑义待确认', '疑义待裁决'] as const;
const QUESTION_BANK_NOT_FOUND_ERROR_MESSAGE = '题库不存在';
const STUDY_PLAN_QUESTION_BANK_MISMATCH_ERROR_MESSAGE = '学习计划题库与当前题库不匹配';
const SQL_RANDOM_QUESTION_ORDER = 'RAND()';
const SQL_CRAM_PACK_PRIORITY_ORDER = `
  (
    CASE WHEN uqs.next_review_at IS NOT NULL AND uqs.next_review_at <= NOW() THEN 100 ELSE 0 END
    + CASE WHEN COALESCE(uqs.is_important, 0) = 1 THEN 80 ELSE 0 END
    + COALESCE(uqs.wrong_count, 0) * 12
    + CASE WHEN ${highFrequencyExistsSql()} THEN 30 ELSE 0 END
    + CASE WHEN uqs.mastery = '不会' THEN 25 ELSE 0 END
    + CASE WHEN uqs.mastery = '模糊' THEN 15 ELSE 0 END
  ) DESC,
  q.question_number ASC`;

function createSequentialPracticeQuestionOrderSql(typeColumnName: string, questionNumberColumnName: string): string {
  const typeOrderCases = PRACTICE_QUESTION_TYPE_ORDER.map((questionType, questionTypeIndex) => (
    `WHEN ${quoteSqlStringLiteral(questionType)} THEN ${questionTypeIndex + 1}`
  )).join(' ');
  return `CASE ${typeColumnName} ${typeOrderCases} ELSE ${PRACTICE_QUESTION_TYPE_ORDER.length + 1} END ASC, ${questionNumberColumnName} ASC`;
}

function quoteSqlStringLiteral(value: string): string {
  return `'${value.replace(/'/gu, "''")}'`;
}

export function createMySqlRepository(pool: Pool): StudyRepository {
  return new MySqlRepository(pool);
}

class MySqlRepository implements StudyRepository {
  private readonly categoriesCache = createJsonCache<Awaited<ReturnType<StudyRepository['getCategories']>>>({
    ttlMs: USER_CACHE_TTL_MS,
  });
  private readonly statsCache = createJsonCache<StudyStats>({
    ttlMs: USER_CACHE_TTL_MS,
  });

  constructor(private readonly pool: Pool) {}

  async verifyLogin(username: string, password: string): Promise<AppUser | null> {
    const rows = await queryRows(this.pool, 'SELECT id, username, password_hash FROM users WHERE username = ? LIMIT 1', [username]);
    const userRow = rows[0];
    if (!userRow) {
      return null;
    }

    const passwordMatches = await bcrypt.compare(password, String(userRow.password_hash));
    if (!passwordMatches) {
      return null;
    }

    return {
      id: Number(userRow.id),
      username: String(userRow.username)
    };
  }

  async getUserById(userId: number): Promise<AppUser | null> {
    const rows = await queryRows(this.pool, 'SELECT id, username FROM users WHERE id = ? LIMIT 1', [userId]);
    const userRow = rows[0];
    if (!userRow) {
      return null;
    }

    return {
      id: Number(userRow.id),
      username: String(userRow.username)
    };
  }

  async getUserProfileSettings(userId: number): Promise<UserProfileSettings> {
    const rows = await queryRows(
      this.pool,
      `SELECT
         display_name,
         bio,
         default_practice_mode,
         default_practice_run_mode,
         default_batch_size,
         skip_mastered_by_default,
         auto_advance_on_correct,
         reveal_answer_on_wrong,
         daily_study_minutes,
         review_task_intensity,
         review_study_mode,
         default_exam_question_count,
         default_exam_duration_minutes,
         enable_daily_reminder,
         updated_at
       FROM user_preferences
       WHERE user_id = ?
       LIMIT 1`,
      [userId]
    );
    const row = rows[0];
    if (!row) {
      return createDefaultUserProfileSettings();
    }

    return mapUserProfileSettings(row);
  }

  async upsertUserProfileSettings(userId: number, input: UpsertUserProfileSettingsInput): Promise<UserProfileSettings> {
    const normalizedSettings = normalizeUserProfileSettingsInput(input);
    await this.pool.execute(
      `INSERT INTO user_preferences (
         user_id,
         display_name,
         bio,
         default_practice_mode,
         default_practice_run_mode,
         default_batch_size,
         skip_mastered_by_default,
         auto_advance_on_correct,
         reveal_answer_on_wrong,
         daily_study_minutes,
         review_task_intensity,
         review_study_mode,
         default_exam_question_count,
         default_exam_duration_minutes,
         enable_daily_reminder
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         display_name = VALUES(display_name),
         bio = VALUES(bio),
         default_practice_mode = VALUES(default_practice_mode),
         default_practice_run_mode = VALUES(default_practice_run_mode),
         default_batch_size = VALUES(default_batch_size),
         skip_mastered_by_default = VALUES(skip_mastered_by_default),
         auto_advance_on_correct = VALUES(auto_advance_on_correct),
         reveal_answer_on_wrong = VALUES(reveal_answer_on_wrong),
         daily_study_minutes = VALUES(daily_study_minutes),
         review_task_intensity = VALUES(review_task_intensity),
         review_study_mode = VALUES(review_study_mode),
         default_exam_question_count = VALUES(default_exam_question_count),
         default_exam_duration_minutes = VALUES(default_exam_duration_minutes),
         enable_daily_reminder = VALUES(enable_daily_reminder)`,
      [
        userId,
        normalizedSettings.displayName,
        normalizedSettings.bio,
        normalizedSettings.defaultPracticeMode,
        normalizedSettings.defaultPracticeRunMode,
        normalizedSettings.defaultBatchSize,
        normalizedSettings.skipMasteredByDefault ? 1 : 0,
        normalizedSettings.autoAdvanceOnCorrect ? 1 : 0,
        normalizedSettings.revealAnswerOnWrong ? 1 : 0,
        normalizedSettings.dailyStudyMinutes,
        normalizedSettings.reviewTaskIntensity,
        normalizedSettings.reviewStudyMode,
        normalizedSettings.defaultExamQuestionCount,
        normalizedSettings.defaultExamDurationMinutes,
        normalizedSettings.enableDailyReminder ? 1 : 0,
      ]
    );
    return this.getUserProfileSettings(userId);
  }

  async getCategories(userId: number, scope: QuestionBankScope) {
    const cacheKey = getUserCacheKey('categories', userId, scope.questionBankExamId);
    const cachedCategories = this.categoriesCache.get(cacheKey);
    if (cachedCategories) {
      return cachedCategories;
    }

    const [chapterRows, typeRows, difficultyRows] = await Promise.all([
      queryRows(
        this.pool,
        `SELECT c.name, COUNT(q.id) AS question_count,
                COALESCE(SUM(uqs.answered_count), 0) AS answered,
                COALESCE(SUM(uqs.correct_count), 0) AS correct
         FROM questions q
         JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
         JOIN chapters c ON c.id = q.chapter_id
         LEFT JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?
         GROUP BY c.id, c.name
         ORDER BY COALESCE(NULLIF(FIELD(c.name, ${COURSEWARE_CHAPTER_ORDER_PLACEHOLDERS}), 0), 999999), c.name ASC`,
        [scope.questionBankExamId, userId, ...COURSEWARE_CHAPTERS]
      ),
      queryRows(
        this.pool,
        `SELECT q.type, COUNT(*) AS question_count
         FROM questions q
         JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
         GROUP BY type
         ORDER BY type ASC`,
        [scope.questionBankExamId]
      ),
      queryRows(
        this.pool,
        `SELECT q.difficulty, COUNT(*) AS question_count
         FROM questions q
         JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
         GROUP BY difficulty
         ORDER BY difficulty ASC`,
        [scope.questionBankExamId]
      ),
    ]);

    const categories = {
      chapters: chapterRows.map((row) => ({
        name: String(row.name),
        questionCount: Number(row.question_count),
        answered: Number(row.answered),
        correctRate: toRate(Number(row.correct), Number(row.answered)),
      })),
      questionTypes: typeRows.map((row) => ({
        type: String(row.type),
        questionCount: Number(row.question_count),
      })),
      difficulties: difficultyRows.map((row) => ({
        difficulty: String(row.difficulty),
        questionCount: Number(row.question_count),
      })),
    };
    this.categoriesCache.set(cacheKey, categories);
    return categories;
  }

  async getLearningCenter(userId: number, scope: QuestionBankScope) {
    const rows = await queryRows(
      this.pool,
      `SELECT c.name AS chapter_name,
              kp.name AS knowledge_point_name,
              q.question_number,
              COALESCE(uqs.answered_count, 0) AS answered_count,
              COALESCE(uqs.correct_count, 0) AS correct_count,
              uqs.mastery,
              COALESCE(uqs.wrong_count, 0) AS wrong_count
       FROM questions q
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       JOIN chapters c ON c.id = q.chapter_id
       JOIN knowledge_points kp ON kp.id = q.knowledge_point_id
       LEFT JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?
       ORDER BY q.question_number ASC`,
      [scope.questionBankExamId, userId]
    );

    const questionSnapshots = rows.map<LearningQuestionSnapshot>((row) => ({
      chapter: String(row.chapter_name),
      knowledgePoint: String(row.knowledge_point_name),
      questionNumber: Number(row.question_number),
      answeredCount: Number(row.answered_count),
      correctCount: Number(row.correct_count),
      mastery: parseMasteryState(row.mastery),
      wrongCount: Number(row.wrong_count),
    }));

    return buildLearningCenterResponse(questionSnapshots);
  }

  async searchQuestions(input: SearchQuestionsInput): Promise<StudyQuestion[]> {
    const rows = await this.selectQuestionRows(input, {
      limit: input.limit ?? DEFAULT_SEARCH_LIMIT,
      offset: input.offset ?? 0,
      orderBy: input.scope === 'cramPack' ? SQL_CRAM_PACK_PRIORITY_ORDER : SQL_ASCENDING_QUESTION_ORDER,
    });
    return this.hydrateQuestions(input.userId, rows);
  }

  async getQuestion(userId: number, questionId: number, scope: QuestionBankScope): Promise<StudyQuestion | null> {
    const questionMap = await this.getQuestionsByIdsForUser(userId, [questionId], scope);
    return questionMap.get(questionId) ?? null;
  }

  async updateQuestion(input: UpdateQuestionInput): Promise<StudyQuestion> {
    await withTransaction(this.pool, async (connection) => {
      const existingQuestionRows = await queryRows(connection, 'SELECT id FROM questions WHERE id = ? LIMIT 1', [input.questionId]);
      if (!existingQuestionRows[0]) {
        throw new NotFoundError(`Question ${input.questionId} not found`);
      }

      let chapterId: number | null = null;
      let knowledgePointId: number | null = null;
      if (input.chapter || input.knowledgePoint) {
        const currentRows = await queryRows(
          connection,
          `SELECT q.chapter_id, q.knowledge_point_id, c.name AS chapter_name, kp.name AS knowledge_point_name
           FROM questions q
           JOIN chapters c ON c.id = q.chapter_id
           JOIN knowledge_points kp ON kp.id = q.knowledge_point_id
           WHERE q.id = ? LIMIT 1`,
          [input.questionId]
        );
        const currentRow = currentRows[0];
        const chapterName = input.chapter ?? String(currentRow?.chapter_name ?? '未分类');
        const knowledgePointName = input.knowledgePoint ?? String(currentRow?.knowledge_point_name ?? '未分类知识点');
        chapterId = await this.ensureChapter(chapterName, connection);
        knowledgePointId = await this.ensureKnowledgePoint(chapterId, knowledgePointName, connection);
      }

      const updateFields: string[] = [];
      const updateValues: unknown[] = [];
      addUpdateField(updateFields, updateValues, 'question_text', input.question);
      addUpdateField(updateFields, updateValues, 'question_html', input.questionHtml);
      addUpdateField(updateFields, updateValues, 'reference_answer', input.referenceAnswer);
      addUpdateField(updateFields, updateValues, 'answer_text', input.answerText);
      addUpdateField(updateFields, updateValues, 'answer_html', input.answerHtml);
      addUpdateField(updateFields, updateValues, 'explanation', input.explanation);
      addUpdateField(updateFields, updateValues, 'explanation_html', input.explanationHtml);
      addUpdateField(updateFields, updateValues, 'answer_constraint', input.answerConstraint);
      addUpdateField(updateFields, updateValues, 'difficulty', input.difficulty);
      addUpdateField(updateFields, updateValues, 'source_type', input.source);
      addUpdateField(updateFields, updateValues, 'chapter_id', chapterId ?? undefined);
      addUpdateField(updateFields, updateValues, 'knowledge_point_id', knowledgePointId ?? undefined);

      if (updateFields.length > 0) {
        await connection.query(
          `UPDATE questions SET ${updateFields.join(', ')} WHERE id = ?`,
          [...updateValues, input.questionId]
        );
      }

      if (input.options) {
        await connection.execute('DELETE FROM question_options WHERE question_id = ?', [input.questionId]);
        await executeBulkInsert(
          connection,
          'INSERT INTO question_options (question_id, option_key, option_text, option_html, is_reference, sort_order)',
          input.options.map((option, optionIndex) => [
            input.questionId,
            option.key.trim().toUpperCase(),
            option.text.trim(),
            option.html ?? option.text,
            option.isReference ? 1 : 0,
            optionIndex,
          ])
        );
      }

      if (input.images) {
        const normalizedImages = normalizeQuestionImagesForStorage(input.images);
        await connection.execute('DELETE FROM question_images WHERE question_id = ?', [input.questionId]);
        await executeBulkInsert(
          connection,
          'INSERT INTO question_images (question_id, field_name, url, relative_path, local_path, public_path)',
          normalizedImages.map((image) => [
            input.questionId,
            image.field,
            image.url,
            image.relativePath,
            image.localPath,
            image.publicPath,
          ])
        );
      }

      if (input.tags) {
        await connection.execute('DELETE FROM question_tag_map WHERE question_id = ?', [input.questionId]);
        await this.replaceQuestionTags(input.questionId, input.tags, connection);
      }
    });
    this.clearUserCaches();

    const updatedQuestion = (await this.getQuestionsByIdsForUser(1, [input.questionId])).get(input.questionId);
    if (!updatedQuestion) {
      throw new NotFoundError(`Question ${input.questionId} not found after update`);
    }
    return updatedQuestion;
  }

  async createPracticeSession(input: CreatePracticeInput): Promise<PracticeSession> {
    const defaultLimit = input.mode === 'cramPack' ? PRACTICE_LIMITS.CRAM_PACK_MAX : PRACTICE_LIMITS.MAX_ALLOWED;
    const limit = input.limit ?? (input.mode === 'sequential' ? DEFAULT_LIMIT : defaultLimit);
    const questionIds = await this.selectPracticeQuestionIds(input, limit);
    await this.ensureQuestionStates(input.userId, questionIds);
    const [result] = await this.pool.execute<ResultSetHeader>(
      'INSERT INTO practice_sessions (user_id, mode, question_ids) VALUES (?, ?, ?)',
      [input.userId, input.mode, JSON.stringify(questionIds)]
    );

    return {
      id: Number(result.insertId),
      mode: input.mode,
      questionIds,
      createdAt: new Date().toISOString()
    };
  }

  async getPracticeSession(userId: number, sessionId: number, scope: QuestionBankScope): Promise<PracticeSession | null> {
    const rows = await queryRows(
      this.pool,
      `SELECT ps.id, ps.mode, ps.question_ids, ps.created_at
       FROM practice_sessions ps
       WHERE ps.id = ?
         AND ps.user_id = ?
         AND NOT EXISTS (
           SELECT 1
           FROM JSON_TABLE(
             ps.question_ids,
             '$[*]' COLUMNS (question_id BIGINT PATH '$')
           ) session_question
           LEFT JOIN questions q ON q.id = session_question.question_id
           LEFT JOIN question_banks qb ON qb.id = q.bank_id
           WHERE q.id IS NULL OR qb.id IS NULL OR qb.exam_id <> ?
         )
       LIMIT 1`,
      [sessionId, userId, scope.questionBankExamId]
    );
    const sessionRow = rows[0];
    if (!sessionRow) {
      return null;
    }

    return {
      id: Number(sessionRow.id),
      mode: String(sessionRow.mode) as PracticeSession['mode'],
      questionIds: parseJsonNumberArray(sessionRow.question_ids),
      createdAt: dateToIso(sessionRow.created_at)
    };
  }

  async getPracticeQuestions(userId: number, sessionId: number, scope: QuestionBankScope): Promise<StudyQuestion[]> {
    const session = await this.getPracticeSession(userId, sessionId, scope);
    if (!session) {
      return [];
    }

    const questionMap = await this.getQuestionsByIdsForUser(userId, session.questionIds);
    return session.questionIds.map((questionId) => questionMap.get(questionId)).filter(isStudyQuestion);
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

    return this.recordAnswer({
      userId: input.userId,
      questionId: input.questionId,
      answers: input.answers,
      elapsedSeconds: input.elapsedSeconds,
      source: ANSWER_SOURCE_PRACTICE,
      sessionId: input.sessionId
    });
  }

  async resetPracticeProgress(userId: number, scope: QuestionBankScope): Promise<void> {
    await withTransaction(this.pool, async (connection) => {
      const practiceSessionRows = await queryRows(
        connection,
        `SELECT ps.id, ps.question_ids
         FROM practice_sessions ps
         WHERE ps.user_id = ?
         FOR UPDATE`,
        [userId]
      );
      const scopedQuestionRows = await queryRows(
        connection,
        `SELECT DISTINCT session_question.question_id
         FROM practice_sessions ps
         JOIN JSON_TABLE(
           ps.question_ids,
           '$[*]' COLUMNS (question_id BIGINT PATH '$')
         ) session_question
         JOIN questions q ON q.id = session_question.question_id
         JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
         WHERE ps.user_id = ?`,
        [scope.questionBankExamId, userId]
      );
      const scopedQuestionIds = new Set(scopedQuestionRows.map((row) => Number(row.question_id)));
      const sessionIdsToDelete: number[] = [];
      const mixedSessionUpdates: Array<{ sessionId: number; retainedQuestionIds: number[] }> = [];
      for (const sessionRow of practiceSessionRows) {
        const sessionQuestionIds = parseJsonNumberArray(sessionRow.question_ids);
        const retainedQuestionIds = sessionQuestionIds.filter((questionId) => !scopedQuestionIds.has(questionId));
        if (retainedQuestionIds.length === sessionQuestionIds.length) {
          continue;
        }
        const sessionId = Number(sessionRow.id);
        if (retainedQuestionIds.length === 0) {
          sessionIdsToDelete.push(sessionId);
          continue;
        }
        mixedSessionUpdates.push({ sessionId, retainedQuestionIds });
      }
      if (sessionIdsToDelete.length > 0) {
        await executeStatement(
          connection,
          `DELETE FROM practice_sessions WHERE user_id = ? AND id IN (${sessionIdsToDelete.map(() => '?').join(',')})`,
          [userId, ...sessionIdsToDelete]
        );
      }
      for (const mixedSessionUpdate of mixedSessionUpdates) {
        await executeStatement(
          connection,
          'UPDATE practice_sessions SET question_ids = ? WHERE user_id = ? AND id = ?',
          [JSON.stringify(mixedSessionUpdate.retainedQuestionIds), userId, mixedSessionUpdate.sessionId]
        );
      }
      await executeStatement(
        connection,
        `DELETE ar
         FROM answer_records ar
         JOIN questions q ON q.id = ar.question_id
         JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
         WHERE ar.user_id = ? AND ar.source = ?`,
        [scope.questionBankExamId, userId, ANSWER_SOURCE_PRACTICE]
      );
      await executeStatement(
        connection,
        `UPDATE user_question_state uqs
         JOIN questions q ON q.id = uqs.question_id
         JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
         SET uqs.mastery = NULL,
             review_level = 0,
             next_review_at = NULL,
             wrong_count = 0,
             correct_count = 0,
             answered_count = 0,
             last_answered_at = NULL
         WHERE uqs.user_id = ?`,
        [scope.questionBankExamId, userId]
      );
      await this.rebuildQuestionStatesFromAnswerHistory(userId, scope, connection);
    });
    this.invalidateUserCaches(userId);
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
    await withTransaction(this.pool, async (connection) => {
      const existingQuestionRows = await queryRows(
        connection,
        `SELECT q.id
         FROM questions q
         JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
         WHERE q.id = ?
         LIMIT 1`,
        [input.questionBankExamId, input.questionId]
      );
      if (existingQuestionRows.length === 0) {
        throw new NotFoundError('题目不存在');
      }

      await this.ensureQuestionState(input.userId, input.questionId, connection);

      const updateFields: string[] = [];
      const updateValues: unknown[] = [];
      addUpdateField(updateFields, updateValues, 'is_favorite', typeof input.isFavorite === 'boolean' ? (input.isFavorite ? 1 : 0) : undefined);
      addUpdateField(updateFields, updateValues, 'is_important', typeof input.isImportant === 'boolean' ? (input.isImportant ? 1 : 0) : undefined);

      if (input.mastery !== undefined) {
        const currentState = await this.getQuestionState(input.userId, input.questionId, connection);
        const nextReviewState = resolveReviewStateForManualMastery(currentState, input.mastery);
        addUpdateField(updateFields, updateValues, 'mastery', nextReviewState.mastery);
        addUpdateField(updateFields, updateValues, 'review_level', input.reviewLevel ?? nextReviewState.reviewLevel);
        addUpdateField(updateFields, updateValues, 'wrong_count', nextReviewState.wrongCount);
        addUpdateField(
          updateFields,
          updateValues,
          'next_review_at',
          input.nextReviewAt !== undefined
            ? (input.nextReviewAt ? new Date(input.nextReviewAt) : null)
            : (nextReviewState.nextReviewAt ? new Date(nextReviewState.nextReviewAt) : null)
        );
      } else {
        addUpdateField(updateFields, updateValues, 'review_level', input.reviewLevel);
        addUpdateField(updateFields, updateValues, 'next_review_at', input.nextReviewAt !== undefined ? (input.nextReviewAt ? new Date(input.nextReviewAt) : null) : undefined);
      }

      if (updateFields.length > 0) {
        await connection.execute(
          `UPDATE user_question_state SET ${updateFields.join(', ')} WHERE user_id = ? AND question_id = ?`,
          [...updateValues, input.userId, input.questionId] as never[]
        );
      }
    });

    this.invalidateUserCaches(input.userId);
    return this.getQuestionState(input.userId, input.questionId);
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
    const rows = questionTypes.length > 0
      ? await queryRows(
        this.pool,
        `SELECT q.id
         FROM questions q
         JOIN question_banks b ON b.id = q.bank_id
         WHERE b.exam_id = ? AND q.type IN (${questionTypes.map(() => '?').join(',')})
           AND ${scoredQuestionEligibilitySql()}
         ORDER BY q.id ASC`,
        [input.questionBankExamId, ...questionTypes, ...EXCLUDED_SCORED_QUESTION_TAGS]
      )
      : await queryRows(
        this.pool,
        `SELECT q.id
         FROM questions q
         JOIN question_banks b ON b.id = q.bank_id
         WHERE b.exam_id = ?
           AND ${scoredQuestionEligibilitySql()}
         ORDER BY q.id ASC`,
        [input.questionBankExamId, ...EXCLUDED_SCORED_QUESTION_TAGS]
      );
    if (rows.length === 0) {
      throw new BadRequestError('当前题型范围没有可用题目');
    }
    const questionIds = shuffleNumbers(rows.map((row) => Number(row.id))).slice(0, input.questionCount);
    await this.ensureQuestionStates(input.userId, questionIds);

    const [result] = await this.pool.execute<ResultSetHeader>(
      'INSERT INTO exam_sessions (user_id, question_ids, question_types, question_type_points, duration_minutes, total_questions) VALUES (?, ?, ?, ?, ?, ?)',
      [
        input.userId,
        JSON.stringify(questionIds),
        JSON.stringify(questionTypes),
        JSON.stringify(questionTypePoints),
        input.durationMinutes,
        questionIds.length,
      ]
    );

    return {
      id: Number(result.insertId),
      questionIds,
      questionTypes,
      questionTypePoints,
      durationMinutes: input.durationMinutes,
      startedAt: new Date().toISOString(),
      submittedAt: null
    };
  }

  async getExamQuestions(userId: number, examId: number, scope: QuestionBankScope): Promise<StudyQuestion[]> {
    const rows = await queryRows(
      this.pool,
      `SELECT es.question_ids
       FROM exam_sessions es
       WHERE es.id = ? AND es.user_id = ?
         AND ${examSessionQuestionBankScopeSql('es')}
       LIMIT 1`,
      [examId, userId, scope.questionBankExamId, scope.questionBankExamId]
    );
    const examRow = rows[0];
    if (!examRow) {
      return [];
    }

    const questionIds = parseJsonNumberArray(examRow.question_ids);
    const questionMap = await this.getQuestionsByIdsForUser(userId, questionIds, scope);
    if (questionMap.size !== new Set(questionIds).size) {
      return [];
    }
    return questionIds.map((questionId) => questionMap.get(questionId)).filter(isStudyQuestion);
  }

  async submitExam(input: { userId: number; examId: number; questionBankExamId: number; answers: ExamAnswerInput[] }): Promise<ExamReport> {
    const rows = await queryRows(
      this.pool,
      `SELECT es.id, es.question_ids, es.question_type_points, es.submitted_at
       FROM exam_sessions es
       WHERE es.id = ? AND es.user_id = ?
         AND ${examSessionQuestionBankScopeSql('es')}
       LIMIT 1`,
      [input.examId, input.userId, input.questionBankExamId, input.questionBankExamId]
    );
    const examRow = rows[0];
    if (!examRow) {
      throw new NotFoundError('Exam not found');
    }
    if (examRow.submitted_at) {
      throw new ConflictError('Exam already submitted');
    }

    const questionIds = parseJsonNumberArray(examRow.question_ids);
    const questionTypePoints = parseJsonNumberMap(examRow.question_type_points);
    const questionMap = await this.getQuestionsByIdsForUser(input.userId, questionIds, input);
    if (questionMap.size !== new Set(questionIds).size) {
      throw new NotFoundError('Exam not found');
    }
    const answersByQuestion = new Map(input.answers.map((answer) => [answer.questionId, answer]));
    const answerJudgements = questionIds.map<ExamAnswerJudgement>((questionId) => {
      const question = questionMap.get(questionId);
      if (!question) {
        throw new NotFoundError(`Question ${questionId} not found`);
      }
      const answer = answersByQuestion.get(questionId);
      const submittedAnswers = answer?.answers ?? [];
      return {
        questionId,
        questionType: question.type,
        submittedAnswers,
        elapsedSeconds: answer?.elapsedSeconds ?? 0,
        result: judgeAnswer(question.type, normalizeReferenceAnswer(question.referenceAnswer, question.type), submittedAnswers),
      };
    });

    const correctCount = answerJudgements.filter((answerJudgement) => answerJudgement.result.isCorrect).length;
    const elapsedSeconds = answerJudgements.reduce((totalElapsedSeconds, answerJudgement) => totalElapsedSeconds + answerJudgement.elapsedSeconds, 0);
    const wrongQuestionIds = answerJudgements
      .filter((answerJudgement) => !answerJudgement.result.isCorrect)
      .map((answerJudgement) => answerJudgement.questionId);

    const reportBase: Omit<ExamReport, 'rank' | 'totalAttempts' | 'percentile'> = {
      examId: input.examId,
      totalQuestions: questionIds.length,
      correctCount,
      score: calculateWeightedExamScore(answerJudgements.map((answerJudgement) => ({
        questionType: answerJudgement.questionType,
        isCorrect: answerJudgement.result.isCorrect,
      })), questionTypePoints),
      elapsedSeconds,
      wrongQuestionIds,
    };
    let examRanking: Pick<ExamReport, 'rank' | 'totalAttempts' | 'percentile'> = createDefaultExamRanking();

    await withTransaction(this.pool, async (connection) => {
      const lockRows = await queryRows(
        connection,
        `SELECT es.submitted_at
         FROM exam_sessions es
         WHERE es.id = ? AND es.user_id = ?
           AND ${examSessionQuestionBankScopeSql('es')}
         LIMIT 1 FOR UPDATE`,
        [input.examId, input.userId, input.questionBankExamId, input.questionBankExamId]
      );
      const lockedExamRow = lockRows[0];
      if (!lockedExamRow) {
        throw new NotFoundError('Exam not found');
      }
      if (lockedExamRow.submitted_at) {
        throw new ConflictError('Exam already submitted');
      }

      await this.ensureQuestionStates(input.userId, questionIds, connection);
      for (const answerJudgement of answerJudgements) {
        await this.applyAnswerCounters(input.userId, answerJudgement.questionId, answerJudgement.result.isCorrect, connection);
      }
      await this.insertAnswerRecords(input.userId, ANSWER_SOURCE_EXAM, null, answerJudgements, connection);
      await this.insertInferredWrongReasonRecords(input.userId, answerJudgements, connection);
      await this.insertExamAnswers(input.examId, answerJudgements, connection);
      for (const questionId of new Set(questionIds)) {
        await this.updateLearningStateFromAnswer(input.userId, questionId, connection);
      }
      await connection.execute(
        'UPDATE exam_sessions SET submitted_at = NOW(), score = ?, correct_count = ?, elapsed_seconds = ?, wrong_question_ids = ? WHERE id = ? AND user_id = ?',
        [reportBase.score, reportBase.correctCount, reportBase.elapsedSeconds, JSON.stringify(wrongQuestionIds), input.examId, input.userId]
      );
      examRanking = await this.buildExamRanking(
        input.userId,
        input.questionBankExamId,
        reportBase.score,
        reportBase.elapsedSeconds,
        connection
      );
    });
    this.invalidateUserCaches(input.userId);

    return {
      ...reportBase,
      ...examRanking,
    };
  }

  async getStats(userId: number, scope: QuestionBankScope): Promise<StudyStats> {
    const cacheKey = getUserCacheKey('stats', userId, scope.questionBankExamId);
    const cachedStats = this.statsCache.get(cacheKey);
    if (cachedStats) {
      return cachedStats;
    }

    const [
      answerSummaryRows,
      stateSummaryRows,
      highFrequencyWrongRows,
      questionCountRows,
      answeredQuestionCountRows,
      answeredDateRows,
      dailyAnswerTrend,
      chapterAccuracy,
      knowledgePointMastery,
      weakKnowledgePoints,
      weakTrainingRecommendations,
      examTrend,
    ] = await Promise.all([
      queryRows(
        this.pool,
        `SELECT COUNT(*) AS total_answered,
                COALESCE(SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END), 0) AS correct_count,
                COALESCE(SUM(CASE WHEN ar.is_correct = 0 THEN 1 ELSE 0 END), 0) AS wrong_answer_count,
                COALESCE(SUM(CASE WHEN DATE(ar.answered_at) = CURRENT_DATE THEN 1 ELSE 0 END), 0) AS today_answered,
                COALESCE(ROUND(AVG(ar.elapsed_seconds)), 0) AS average_elapsed_seconds
         FROM answer_records ar
         JOIN questions q ON q.id = ar.question_id
         JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
         WHERE ar.user_id = ?`,
        [scope.questionBankExamId, userId]
      ),
      queryRows(
        this.pool,
        `SELECT COALESCE(SUM(CASE WHEN wrong_count > 0 THEN 1 ELSE 0 END), 0) AS wrong_count,
                COALESCE(SUM(CASE WHEN is_favorite = 1 THEN 1 ELSE 0 END), 0) AS favorite_count
         FROM user_question_state uqs
         JOIN questions q ON q.id = uqs.question_id
         JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
         WHERE uqs.user_id = ?`,
        [scope.questionBankExamId, userId]
      ),
      queryRows(
        this.pool,
        `SELECT COUNT(DISTINCT q.id) AS count_value
         FROM questions q
         JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
         JOIN question_tag_map qtm ON qtm.question_id = q.id
         JOIN question_tags qt ON qt.id = qtm.tag_id
         JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?
         WHERE qt.name = ? AND uqs.wrong_count > 0`,
        [scope.questionBankExamId, userId, HIGH_FREQUENCY_TAG]
      ),
      queryRows(
        this.pool,
        `SELECT COUNT(*) AS count_value
         FROM questions q
         JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?`,
        [scope.questionBankExamId]
      ),
      queryRows(
        this.pool,
        `SELECT COUNT(DISTINCT ar.question_id) AS count_value
         FROM answer_records ar
         JOIN questions q ON q.id = ar.question_id
         JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
         WHERE ar.user_id = ?`,
        [scope.questionBankExamId, userId]
      ),
      queryRows(
        this.pool,
        `SELECT DISTINCT DATE(ar.answered_at) AS answered_date
         FROM answer_records ar
         JOIN questions q ON q.id = ar.question_id
         JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
         WHERE ar.user_id = ?
         ORDER BY answered_date DESC`,
        [scope.questionBankExamId, userId]
      ),
      this.buildDailyAnswerTrend(userId, scope),
      this.buildChapterAccuracy(userId, scope),
      this.buildKnowledgePointMastery(userId, scope),
      this.buildWeakKnowledgePoints(userId, scope),
      this.buildWeakTrainingRecommendations(userId, scope),
      this.buildExamTrend(userId, scope),
    ]);
    const answerSummary = answerSummaryRows[0] ?? {};
    const stateSummary = stateSummaryRows[0] ?? {};
    const totalAnswered = Number(answerSummary.total_answered ?? 0);
    const correctCount = Number(answerSummary.correct_count ?? 0);
    const historicalWrongAnswerCount = Number(answerSummary.wrong_answer_count ?? Math.max(totalAnswered - correctCount, 0));
    const questionCount = Number(questionCountRows[0]?.count_value ?? 0);
    const answeredQuestionCount = Number(answeredQuestionCountRows[0]?.count_value ?? 0);
    const unresolvedWrongCount = Number(stateSummary.wrong_count ?? 0);
    const stats = {
      totalAnswered,
      answeredQuestionCount,
      correctAnswerCount: correctCount,
      historicalWrongAnswerCount,
      unresolvedWrongCount,
      correctRate: toRate(correctCount, totalAnswered),
      wrongCount: unresolvedWrongCount,
      favoriteCount: Number(stateSummary.favorite_count ?? 0),
      todayAnswered: Number(answerSummary.today_answered ?? 0),
      averageElapsedSeconds: Number(answerSummary.average_elapsed_seconds ?? 0),
      dailyAnswerTrend,
      chapterAccuracy,
      knowledgePointMastery,
      weakKnowledgePoints,
      weakTrainingRecommendations,
      examTrend,
      examRankingSummary: buildExamRankingSummary(examTrend),
      highFrequencyWrongCount: Number(highFrequencyWrongRows[0]?.count_value ?? 0),
      streakDays: calculateStreakDaysFromDateKeys(answeredDateRows.map((row) => formatDateKey(row.answered_date))),
      progressPercent: toRate(answeredQuestionCount, questionCount),
    };
    this.statsCache.set(cacheKey, stats);
    return stats;
  }

  async upsertStudyPlan(userId: number, input: UpsertStudyPlanInput, scope: QuestionBankScope): Promise<StudyPlan> {
    const questionBankId = await this.resolveQuestionBankId(scope);
    if (input.questionBankId !== undefined && input.questionBankId !== questionBankId) {
      throw new BadRequestError(STUDY_PLAN_QUESTION_BANK_MISMATCH_ERROR_MESSAGE);
    }
    const totalQuestions = input.totalQuestions ?? await this.getTotalQuestionCount(scope);
    const examName = input.examName?.trim() || STUDY_PLAN_CONSTANTS.DEFAULT_EXAM_NAME;
    const targetScore = input.targetScore ?? STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE;
    const dailyMinutesWeekday = input.dailyMinutesWeekday ?? STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKDAY;
    const dailyMinutesWeekend = input.dailyMinutesWeekend ?? STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKEND;
    const baseLevel = input.baseLevel ?? 'zero';
    const planIntensity = input.planIntensity ?? 'standard';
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
    const dailyGoal = input.dailyGoal
      ?? generatedPlan.dailyNewQuestions + generatedPlan.dailyReviewQuestions + generatedPlan.dailyWrongQuestions;

    await this.pool.execute(
      `INSERT INTO study_plans (
         user_id,
         exam_name,
         question_bank_id,
         exam_date,
         daily_goal,
         target_score,
         reminder_time,
         total_questions,
         daily_minutes_weekday,
         daily_minutes_weekend,
         base_level,
         plan_intensity,
         second_round,
         mock_exam_enabled
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         exam_name = VALUES(exam_name),
         question_bank_id = VALUES(question_bank_id),
         exam_date = VALUES(exam_date),
         daily_goal = VALUES(daily_goal),
         target_score = VALUES(target_score),
         reminder_time = VALUES(reminder_time),
         total_questions = VALUES(total_questions),
         daily_minutes_weekday = VALUES(daily_minutes_weekday),
         daily_minutes_weekend = VALUES(daily_minutes_weekend),
         base_level = VALUES(base_level),
         plan_intensity = VALUES(plan_intensity),
         second_round = VALUES(second_round),
         mock_exam_enabled = VALUES(mock_exam_enabled)`,
      [
        userId,
        examName,
        questionBankId,
        input.examDate,
        dailyGoal,
        targetScore,
        input.reminderTime ?? null,
        totalQuestions,
        dailyMinutesWeekday,
        dailyMinutesWeekend,
        baseLevel,
        planIntensity,
        secondRound ? 1 : 0,
        mockExamEnabled ? 1 : 0,
      ]
    );
    const plan = await this.getStudyPlan(userId, scope);
    if (!plan) {
      throw new Error('Study plan was not saved');
    }
    return plan;
  }

  async getStudyPlan(userId: number, scope: QuestionBankScope): Promise<StudyPlan | null> {
    const rows = await queryRows(
      this.pool,
      `SELECT
         exam_name,
         question_bank_id,
         exam_date,
         daily_goal,
         target_score,
         reminder_time,
         total_questions,
         daily_minutes_weekday,
         daily_minutes_weekend,
         base_level,
         plan_intensity,
         second_round,
         mock_exam_enabled,
         updated_at
       FROM study_plans sp
       JOIN question_banks qb ON qb.id = sp.question_bank_id AND qb.exam_id = ?
       WHERE sp.user_id = ?
       LIMIT 1`,
      [scope.questionBankExamId, userId]
    );
    const row = rows[0];
    if (!row) {
      return null;
    }
    const examDate = dateToIso(row.exam_date).slice(0, 10);
    const totalQuestions = Number(row.total_questions ?? await this.getTotalQuestionCount(scope));
    const dailyMinutesWeekday = Number(row.daily_minutes_weekday ?? STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKDAY);
    const dailyMinutesWeekend = Number(row.daily_minutes_weekend ?? STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKEND);
    const baseLevel = parseStudyBaseLevel(row.base_level);
    const planIntensity = parseStudyPlanIntensity(row.plan_intensity);
    const secondRound = toBoolean(row.second_round);
    const mockExamEnabled = row.mock_exam_enabled === undefined ? true : toBoolean(row.mock_exam_enabled);
    const generatedPlan = buildGeneratedStudyPlanPreview({
      examDate,
      totalQuestions,
      dailyMinutesWeekday,
      dailyMinutesWeekend,
      baseLevel,
      planIntensity,
      secondRound,
      mockExamEnabled,
    });

    return {
      examName: String(row.exam_name ?? STUDY_PLAN_CONSTANTS.DEFAULT_EXAM_NAME),
      questionBankId: Number(row.question_bank_id ?? STUDY_PLAN_CONSTANTS.DEFAULT_QUESTION_BANK_ID),
      examDate,
      dailyGoal: Number(row.daily_goal),
      targetScore: Number(row.target_score ?? STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE),
      reminderTime: row.reminder_time ? String(row.reminder_time) : null,
      totalQuestions,
      dailyMinutesWeekday,
      dailyMinutesWeekend,
      baseLevel,
      planIntensity,
      secondRound,
      mockExamEnabled,
      generatedPlan,
      updatedAt: dateToIso(row.updated_at)
    };
  }

  async getTodayStudyTask(userId: number, scope: QuestionBankScope): Promise<TodayStudyTask> {
    const savedPlan = await this.getStudyPlan(userId, scope);
    const plan = savedPlan ?? createDefaultStudyPlan(await this.getTotalQuestionCount(scope));
    const rows = await queryRows(
      this.pool,
      `SELECT
         SUM(CASE WHEN uqs.answered_count IS NULL OR uqs.answered_count = 0 THEN 1 ELSE 0 END) AS unattempted_count,
         SUM(CASE WHEN uqs.next_review_at IS NOT NULL AND uqs.next_review_at <= NOW() THEN 1 ELSE 0 END) AS due_count
       FROM questions q
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       LEFT JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?`,
      [scope.questionBankExamId, userId]
    );
    const row = rows[0] ?? {};
    const remainingDays = calculateRemainingDays(plan.examDate);
    const todayDueCount = Number(row.due_count ?? 0);
    const unattemptedCount = Number(row.unattempted_count ?? 0);
    const cramPackCountRows = await queryRows(
      this.pool,
      `SELECT COUNT(DISTINCT q.id) AS count_value
       FROM questions q
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       LEFT JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?
       LEFT JOIN question_tag_map qtm ON qtm.question_id = q.id
       LEFT JOIN question_tags qt ON qt.id = qtm.tag_id AND qt.name = '高频'
       WHERE COALESCE(uqs.is_important, 0) = 1
          OR COALESCE(uqs.wrong_count, 0) > 0
          OR uqs.mastery IN ('不会', '模糊')
          OR qt.id IS NOT NULL
          OR (uqs.next_review_at IS NOT NULL AND uqs.next_review_at <= NOW())`,
      [scope.questionBankExamId, userId]
    );
    const wrongCountRows = await queryRows(
      this.pool,
      `SELECT COALESCE(SUM(CASE WHEN wrong_count > 0 THEN 1 ELSE 0 END), 0) AS wrong_count
       FROM user_question_state uqs
       JOIN questions q ON q.id = uqs.question_id
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       WHERE uqs.user_id = ?`,
      [scope.questionBankExamId, userId]
    );
    const highFrequencyWrongRows = await queryRows(
      this.pool,
      `SELECT COUNT(DISTINCT q.id) AS count_value
       FROM questions q
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       JOIN question_tag_map qtm ON qtm.question_id = q.id
       JOIN question_tags qt ON qt.id = qtm.tag_id AND qt.name = ?
       JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?
       WHERE uqs.wrong_count > 0`,
      [scope.questionBankExamId, HIGH_FREQUENCY_TAG, userId]
    );
    const highFrequencyWrongStreakRows = await queryRows(
      this.pool,
      `SELECT COUNT(DISTINCT q.id) AS count_value
       FROM questions q
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       JOIN question_tag_map qtm ON qtm.question_id = q.id
       JOIN question_tags qt ON qt.id = qtm.tag_id AND qt.name = ?
       JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?
       WHERE uqs.wrong_count >= 3`,
      [scope.questionBankExamId, HIGH_FREQUENCY_TAG, userId]
    );
    const highFrequencyRows = await queryRows(
      this.pool,
      `SELECT COUNT(DISTINCT q.id) AS count_value
       FROM questions q
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       JOIN question_tag_map qtm ON qtm.question_id = q.id
       JOIN question_tags qt ON qt.id = qtm.tag_id AND qt.name = ?`,
      [scope.questionBankExamId, HIGH_FREQUENCY_TAG]
    );
    const examCountRows = await queryRows(
      this.pool,
      `SELECT COUNT(*) AS count_value
       FROM exam_sessions es
       WHERE es.user_id = ? AND es.submitted_at IS NOT NULL
         AND ${examSessionQuestionBankScopeSql('es')}`,
      [userId, scope.questionBankExamId, scope.questionBankExamId]
    );
    const todayExamCountRows = await queryRows(
      this.pool,
      `SELECT COUNT(*) AS count_value
       FROM exam_sessions es
       WHERE es.user_id = ? AND es.submitted_at IS NOT NULL AND DATE(es.submitted_at) = CURRENT_DATE
         AND ${examSessionQuestionBankScopeSql('es')}`,
      [userId, scope.questionBankExamId, scope.questionBankExamId]
    );
    const latestExamRows = await queryRows(
      this.pool,
      `SELECT score, submitted_at
       FROM exam_sessions es
       WHERE es.user_id = ? AND es.submitted_at IS NOT NULL
         AND ${examSessionQuestionBankScopeSql('es')}
       ORDER BY es.submitted_at DESC
       LIMIT 1`,
      [userId, scope.questionBankExamId, scope.questionBankExamId]
    );
    const soonForgetRows = await queryRows(
      this.pool,
      `SELECT COUNT(*) AS count_value
       FROM user_question_state uqs
       JOIN questions q ON q.id = uqs.question_id
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       WHERE uqs.user_id = ?
         AND uqs.next_review_at IS NOT NULL
         AND uqs.next_review_at > NOW()
         AND uqs.next_review_at <= DATE_ADD(NOW(), INTERVAL 1 DAY)`,
      [scope.questionBankExamId, userId]
    );
    const todayKey = createRelativeDateKey(0);
    const yesterdayKey = createRelativeDateKey(1);
    const dailyProgressRows = await queryRows(
      this.pool,
      `SELECT DATE(ar.answered_at) AS answer_date, COUNT(*) AS answered_count
       FROM answer_records ar
       JOIN questions q ON q.id = ar.question_id
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       WHERE ar.user_id = ? AND DATE(ar.answered_at) IN (?, ?)
       GROUP BY DATE(ar.answered_at)`,
      [scope.questionBankExamId, userId, todayKey, yesterdayKey]
    );
    const dailyProgressByDate = new Map(
      dailyProgressRows.map((progressRow) => [formatDateKey(progressRow.answer_date), Number(progressRow.answered_count ?? 0)])
    );
    const wrongCount = Number(wrongCountRows[0]?.wrong_count ?? 0);
    const highFrequencyCount = Number(highFrequencyRows[0]?.count_value ?? 0);
    const highFrequencyWrongCount = Number(highFrequencyWrongRows[0]?.count_value ?? 0);
    const highFrequencyWrongStreakCount = Number(highFrequencyWrongStreakRows[0]?.count_value ?? 0);
    const cramPackCount = Math.min(Number(cramPackCountRows[0]?.count_value ?? 0), plan.totalQuestions);
    const examCount = Number(examCountRows[0]?.count_value ?? 0);
    const todayExamCount = Number(todayExamCountRows[0]?.count_value ?? 0);
    const latestExamRow = latestExamRows[0];
    const latestExamScore = latestExamRow ? Number(latestExamRow.score ?? 0) : null;
    const daysSinceLastExam = latestExamRow ? calculateDaysSinceDate(latestExamRow.submitted_at) : null;
    const soonForgetCount = Number(soonForgetRows[0]?.count_value ?? 0);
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
    const wrongQuestionProgressRows = await queryRows(
      this.pool,
      `SELECT COUNT(DISTINCT ar.question_id) AS historical_wrong_question_count,
              COUNT(DISTINCT CASE
                WHEN uqs.mastery = '掌握' AND COALESCE(uqs.wrong_count, 0) = 0 THEN ar.question_id
                ELSE NULL
              END) AS mastered_wrong_question_count
       FROM answer_records ar
       JOIN questions q ON q.id = ar.question_id
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       LEFT JOIN user_question_state uqs ON uqs.user_id = ar.user_id AND uqs.question_id = ar.question_id
       WHERE ar.user_id = ? AND ar.is_correct = 0`,
      [scope.questionBankExamId, userId]
    );
    const wrongQuestionProgressRow = wrongQuestionProgressRows[0] ?? {};
    const stats = await this.getStats(userId, scope);
    const goalInsights = buildStudyGoalInsights({
      plan,
      stats,
      remainingDays,
      todayDueCount,
      todayAnsweredCount,
      yesterdayAnsweredCount,
      unattemptedCount,
      highFrequencyWrongCount,
      historicalWrongQuestionCount: Number(wrongQuestionProgressRow.historical_wrong_question_count ?? 0),
      masteredWrongQuestionCount: Number(wrongQuestionProgressRow.mastered_wrong_question_count ?? 0),
      examCount,
      latestExamScore,
      averageExamScore: latestExamScore,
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
    const savedPlan = await this.getStudyPlan(input.userId, input);
    const plan = savedPlan ?? createDefaultStudyPlan(await this.getTotalQuestionCount(input));
    const remainingDays = calculateRemainingDays(plan.examDate);
    return buildTodayReviewPlan({
      plan,
      remainingDays,
      candidates: await this.loadTodayReviewPlanCandidates(input.userId, input),
      intensity: input.intensity,
      mode: input.mode,
    });
  }

  async addQuestionNote(input: { userId: number; questionId: number; content: string }): Promise<QuestionInteraction> {
    return this.addInteraction('question_notes', input);
  }

  async addQuestionFeedback(input: { userId: number; questionId: number; content: string }): Promise<QuestionInteraction> {
    return this.addInteraction('question_feedback', input);
  }

  async addQuestionComment(input: { userId: number; questionId: number; content: string }): Promise<QuestionInteraction> {
    return this.addInteraction('question_comments', input);
  }

  async getQuestionInteractions(userId: number, questionId: number): Promise<QuestionInteractions> {
    const [notes, feedback, comments] = await Promise.all([
      this.getInteractions('question_notes', userId, questionId),
      this.getInteractions('question_feedback', userId, questionId),
      this.getInteractions('question_comments', userId, questionId)
    ]);
    return { notes, feedback, comments };
  }

  async getWrongBookSummary(userId: number, scope: QuestionBankScope): Promise<WrongBookSummary> {
    const rows = await queryRows(
      this.pool,
      `SELECT COUNT(*) AS total_wrong_count,
              COALESCE(SUM(CASE WHEN DATE(answer_stats.last_wrong_at) = CURRENT_DATE THEN 1 ELSE 0 END), 0) AS today_wrong_count,
              COALESCE(SUM(CASE WHEN answer_stats.total_wrong_count >= 2 OR COALESCE(uqs.wrong_count, 0) >= 2 THEN 1 ELSE 0 END), 0) AS repeated_wrong_count,
              COALESCE(SUM(CASE WHEN uqs.next_review_at IS NOT NULL AND uqs.next_review_at <= NOW() AND COALESCE(uqs.mastery, '') <> '掌握' THEN 1 ELSE 0 END), 0) AS due_review_count,
              COALESCE(SUM(CASE WHEN uqs.mastery = '掌握' AND COALESCE(uqs.wrong_count, 0) = 0 THEN 1 ELSE 0 END), 0) AS mastered_count,
              COALESCE(SUM(CASE WHEN ${highFrequencyExistsSql()} THEN 1 ELSE 0 END), 0) AS high_frequency_wrong_count
       FROM questions q
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?
       JOIN (
         SELECT question_id,
                COALESCE(SUM(CASE WHEN is_correct = 0 THEN 1 ELSE 0 END), 0) AS total_wrong_count,
                MAX(CASE WHEN is_correct = 0 THEN answered_at ELSE NULL END) AS last_wrong_at
         FROM answer_records
         WHERE user_id = ?
         GROUP BY question_id
       ) answer_stats ON answer_stats.question_id = q.id
       WHERE answer_stats.total_wrong_count > 0`,
      [scope.questionBankExamId, userId, userId]
    );
    const row = rows[0] ?? {};
    return createWrongBookSummary({
      totalWrongCount: Number(row.total_wrong_count ?? 0),
      todayWrongCount: Number(row.today_wrong_count ?? 0),
      repeatedWrongCount: Number(row.repeated_wrong_count ?? 0),
      dueReviewCount: Number(row.due_review_count ?? 0),
      masteredCount: Number(row.mastered_count ?? 0),
      highFrequencyWrongCount: Number(row.high_frequency_wrong_count ?? 0),
    });
  }

  async listWrongBookQuestions(input: ListWrongBookQuestionsInput): Promise<WrongQuestionCard[]> {
    const rows = await this.queryWrongBookRows({
      userId: input.userId,
      questionBankExamId: input.questionBankExamId,
      category: input.category ?? 'all',
      limit: normalizeWrongBookLimit(input.limit),
      offset: normalizeWrongBookOffset(input.offset),
    });
    return this.mapWrongBookRows(input.userId, rows);
  }

  async getWrongBookQuestionDetail(
    userId: number,
    questionId: number,
    scope: QuestionBankScope
  ): Promise<WrongBookQuestionDetail | null> {
    const rows = await this.queryWrongBookRows({
      userId,
      questionBankExamId: scope.questionBankExamId,
      category: 'all',
      limit: 1,
      offset: 0,
      questionId,
    });
    const card = (await this.mapWrongBookRows(userId, rows))[0];
    if (!card) {
      return null;
    }

    const question = await this.getQuestion(userId, questionId, scope);
    if (!question) {
      return null;
    }

    const [attemptRows, reasonRows] = await Promise.all([
      queryRows(
        this.pool,
        `SELECT id, submitted_answer, is_correct, elapsed_seconds, source, answered_at
         FROM answer_records
         WHERE user_id = ? AND question_id = ?
         ORDER BY answered_at DESC, id DESC`,
        [userId, questionId]
      ),
      queryRows(
        this.pool,
        `SELECT id, question_id, answer_record_id, reason_type, reason_source, created_at
         FROM wrong_reason_records
         WHERE user_id = ? AND question_id = ?
         ORDER BY created_at DESC, id DESC`,
        [userId, questionId]
      ),
    ]);
    const referenceAnswer = normalizeReferenceAnswer(question.referenceAnswer, question.type);
    const attemptHistory: WrongAttemptHistory[] = attemptRows.map((row) => ({
      attemptId: Number(row.id),
      submittedAnswer: parseJsonStringArray(row.submitted_answer),
      correctAnswer: referenceAnswer.values,
      isCorrect: Boolean(row.is_correct),
      durationSeconds: Number(row.elapsed_seconds ?? 0),
      source: String(row.source ?? ''),
      createdAt: dateToIso(row.answered_at),
    }));

    return {
      ...card,
      question,
      attemptHistory,
      reasonRecords: reasonRows.map(mapWrongReasonRecord),
      recommendation: createWrongBookRecommendation(card.wrongStatus, card.nextReviewAt),
    };
  }

  async markWrongReason(input: MarkWrongReasonInput): Promise<WrongReasonRecord> {
    const questionRows = await queryRows(
      this.pool,
      `SELECT q.id
       FROM questions q
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       WHERE q.id = ?
       LIMIT 1`,
      [input.questionBankExamId, input.questionId]
    );
    if (!questionRows[0]) {
      throw new NotFoundError('题目不存在');
    }

    const attemptId = input.attemptId ?? null;
    if (attemptId !== null) {
      const attemptRows = await queryRows(
        this.pool,
        'SELECT id FROM answer_records WHERE id = ? AND user_id = ? AND question_id = ? LIMIT 1',
        [attemptId, input.userId, input.questionId]
      );
      if (!attemptRows[0]) {
        throw new BadRequestError('答题记录不存在');
      }
    }

    const [result] = await this.pool.execute<ResultSetHeader>(
      `INSERT INTO wrong_reason_records (user_id, question_id, answer_record_id, reason_type, reason_source)
       VALUES (?, ?, ?, ?, 'USER_MARKED')`,
      [input.userId, input.questionId, attemptId, input.reasonType]
    );
    const rows = await queryRows(
      this.pool,
      `SELECT id, question_id, answer_record_id, reason_type, reason_source, created_at
       FROM wrong_reason_records
       WHERE id = ?`,
      [result.insertId]
    );
    return mapWrongReasonRecord(rows[0]!);
  }

  private async queryWrongBookRows(input: {
    userId: number;
    questionBankExamId: number;
    category: NonNullable<ListWrongBookQuestionsInput['category']>;
    limit: number;
    offset: number;
    questionId?: number;
  }): Promise<DbRow[]> {
    const whereClauses = ['answer_stats.total_wrong_count > 0'];
    const params: unknown[] = [input.questionBankExamId, input.userId, input.userId];
    if (input.questionId) {
      whereClauses.push('q.id = ?');
      params.push(input.questionId);
    }
    if (input.category === 'today') {
      whereClauses.push('DATE(answer_stats.last_wrong_at) = CURRENT_DATE');
    }
    if (input.category === 'repeated') {
      whereClauses.push('(answer_stats.total_wrong_count >= 2 OR COALESCE(uqs.wrong_count, 0) >= 2)');
    }
    if (input.category === 'dueReview') {
      whereClauses.push("uqs.next_review_at IS NOT NULL AND uqs.next_review_at <= NOW() AND COALESCE(uqs.mastery, '') <> '掌握'");
    }
    if (input.category === 'mastered') {
      whereClauses.push("uqs.mastery = '掌握' AND COALESCE(uqs.wrong_count, 0) = 0");
    }
    if (input.category === 'highFrequency') {
      whereClauses.push(highFrequencyExistsSql());
    }
    params.push(limitSqlNumber(input.limit), limitSqlNumber(input.offset));

    return queryRows(
      this.pool,
      `SELECT q.id AS question_id,
              q.question_number,
              q.type,
              q.question_text,
              q.question_html,
              q.difficulty,
              q.source_type,
              c.name AS chapter_name,
              kp.name AS knowledge_point_name,
              uqs.mastery,
              uqs.review_level,
              uqs.next_review_at,
              COALESCE(uqs.wrong_count, 0) AS continuous_wrong_count,
              answer_stats.total_wrong_count,
              answer_stats.last_wrong_at,
              answer_stats.last_correct_at
       FROM questions q
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       JOIN chapters c ON c.id = q.chapter_id
       JOIN knowledge_points kp ON kp.id = q.knowledge_point_id
       JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?
       JOIN (
         SELECT question_id,
                COALESCE(SUM(CASE WHEN is_correct = 0 THEN 1 ELSE 0 END), 0) AS total_wrong_count,
                MAX(CASE WHEN is_correct = 0 THEN answered_at ELSE NULL END) AS last_wrong_at,
                MAX(CASE WHEN is_correct = 1 THEN answered_at ELSE NULL END) AS last_correct_at
         FROM answer_records
         WHERE user_id = ?
         GROUP BY question_id
       ) answer_stats ON answer_stats.question_id = q.id
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY
         CASE
           WHEN COALESCE(uqs.wrong_count, 0) >= 3 OR (answer_stats.total_wrong_count >= 3 AND uqs.mastery = '不会') THEN 90
           WHEN uqs.next_review_at IS NOT NULL AND uqs.next_review_at <= NOW() AND COALESCE(uqs.mastery, '') <> '掌握' THEN 85
           WHEN answer_stats.total_wrong_count >= 2 OR COALESCE(uqs.wrong_count, 0) >= 2 THEN 70
           ELSE 50
         END DESC,
         answer_stats.last_wrong_at DESC,
         q.question_number ASC
       LIMIT ? OFFSET ?`,
      params
    );
  }

  private async mapWrongBookRows(userId: number, rows: DbRow[]): Promise<WrongQuestionCard[]> {
    const questionIds = rows.map((row) => Number(row.question_id));
    const [tagsByQuestion, continuousCorrectCounts] = await Promise.all([
      this.loadTags(questionIds),
      this.loadContinuousCorrectCounts(userId, questionIds),
    ]);
    return rows.map((row) => {
      const questionId = Number(row.question_id);
      const tags = tagsByQuestion.get(questionId) ?? [];
      const state: QuestionState = {
        questionId,
        isFavorite: false,
        isImportant: false,
        mastery: row.mastery ? String(row.mastery) as MasteryState : null,
        reviewLevel: Number(row.review_level ?? 0),
        nextReviewAt: row.next_review_at ? dateToIso(row.next_review_at) : null,
        wrongCount: Number(row.continuous_wrong_count ?? 0),
        correctCount: 0,
        answeredCount: 0,
        lastAnsweredAt: null,
      };
      const question = createWrongBookStudyQuestion(row, tags, state);
      const totalWrongCount = Number(row.total_wrong_count ?? 0);
      const continuousCorrectCount = continuousCorrectCounts.get(questionId) ?? 0;
      const wrongStatus = resolveWrongStatus({
        state,
        totalWrongCount,
        continuousCorrectCount,
      });
      return {
        questionId,
        questionNumber: question.questionNumber,
        stemSummary: createWrongQuestionStemSummary(question),
        questionType: question.type,
        chapterName: question.chapter,
        knowledgePointName: question.knowledgePoint,
        wrongCount: totalWrongCount,
        continuousWrongCount: state.wrongCount,
        continuousCorrectCount,
        masteryLevel: state.reviewLevel,
        wrongStatus,
        reviewPriority: resolveWrongReviewPriority(wrongStatus),
        nextReviewAt: state.nextReviewAt,
        lastWrongAt: row.last_wrong_at ? dateToIso(row.last_wrong_at) : null,
        lastCorrectAt: row.last_correct_at ? dateToIso(row.last_correct_at) : null,
        tags,
      };
    });
  }

  private async loadContinuousCorrectCounts(userId: number, questionIds: number[]): Promise<Map<number, number>> {
    const uniqueQuestionIds = [...new Set(questionIds)].filter((questionId) => Number.isFinite(questionId));
    const continuousCorrectCounts = new Map(uniqueQuestionIds.map((questionId) => [questionId, 0]));
    if (uniqueQuestionIds.length === 0) {
      return continuousCorrectCounts;
    }

    const rows = await queryRows(
      this.pool,
      `SELECT question_id, is_correct
       FROM answer_records
       WHERE user_id = ? AND question_id IN (${uniqueQuestionIds.map(() => '?').join(',')})
       ORDER BY question_id ASC, answered_at DESC, id DESC`,
      [userId, ...uniqueQuestionIds]
    );
    const closedQuestionIds = new Set<number>();
    const answerCorrectnessByQuestion = new Map<number, boolean[]>();
    for (const row of rows) {
      const questionId = Number(row.question_id);
      if (closedQuestionIds.has(questionId)) {
        continue;
      }
      const answerCorrectness = answerCorrectnessByQuestion.get(questionId) ?? [];
      const isCorrect = Boolean(row.is_correct);
      answerCorrectness.push(isCorrect);
      if (!isCorrect) {
        closedQuestionIds.add(questionId);
      }
      answerCorrectnessByQuestion.set(questionId, answerCorrectness);
    }
    for (const [questionId, answerCorrectnessNewestFirst] of answerCorrectnessByQuestion) {
      continuousCorrectCounts.set(questionId, countContinuousCorrectFromNewestFirst(answerCorrectnessNewestFirst));
    }
    return continuousCorrectCounts;
  }

  private async recordAnswer(input: {
    userId: number;
    questionId: number;
    answers: string[];
    elapsedSeconds: number;
    source: 'practice' | 'exam';
    sessionId: number | null;
  }): Promise<AnswerRecordResult> {
    const questionMap = await this.getQuestionsByIdsForUser(input.userId, [input.questionId]);
    const question = questionMap.get(input.questionId);
    if (!question) {
      throw new NotFoundError(`Question ${input.questionId} not found`);
    }

    const result = judgeAnswer(question.type, normalizeReferenceAnswer(question.referenceAnswer, question.type), input.answers);
    const answerJudgement: ExamAnswerJudgement = {
      questionId: input.questionId,
      questionType: question.type,
      submittedAnswers: input.answers,
      elapsedSeconds: input.elapsedSeconds,
      result,
    };
    const state = await withTransaction(this.pool, async (connection) => {
      await this.ensureQuestionState(input.userId, input.questionId, connection);
      await this.applyAnswerCounters(input.userId, input.questionId, result.isCorrect, connection);
      await this.insertAnswerRecords(
        input.userId,
        input.source,
        input.sessionId,
        [answerJudgement],
        connection
      );
      await this.insertInferredWrongReasonRecords(input.userId, [answerJudgement], connection);
      await this.updateLearningStateFromAnswer(input.userId, input.questionId, connection);
      return this.getQuestionState(input.userId, input.questionId, connection);
    });
    this.invalidateUserCaches(input.userId);
    const updatedQuestion = {
      ...question,
      state,
    };

    return {
      result,
      question: updatedQuestion,
      state,
    };
  }

  private async applyAnswerCounters(userId: number, questionId: number, isCorrect: boolean, executor: DbExecutor = this.pool): Promise<void> {
    await executeStatement(
      executor,
      `UPDATE user_question_state
       SET answered_count = answered_count + 1,
           correct_count = correct_count + ?,
           wrong_count = CASE WHEN ? = 1 THEN 0 ELSE wrong_count + 1 END,
           last_answered_at = NOW()
       WHERE user_id = ? AND question_id = ?`,
      [isCorrect ? 1 : 0, isCorrect ? 1 : 0, userId, questionId]
    );
  }

  private async insertAnswerRecords(
    userId: number,
    source: 'practice' | 'exam',
    sessionId: number | null,
    answerJudgements: ExamAnswerJudgement[],
    executor: DbExecutor = this.pool
  ): Promise<void> {
    await executeBulkInsert(
      executor,
      'INSERT INTO answer_records (user_id, question_id, session_id, source, submitted_answer, is_correct, elapsed_seconds)',
      answerJudgements.map((answerJudgement) => [
        userId,
        answerJudgement.questionId,
        sessionId,
        source,
        JSON.stringify(answerJudgement.result.submittedValues),
        answerJudgement.result.isCorrect ? 1 : 0,
        answerJudgement.elapsedSeconds,
      ])
    );
  }

  private async insertInferredWrongReasonRecords(
    userId: number,
    answerJudgements: ExamAnswerJudgement[],
    executor: DbExecutor = this.pool
  ): Promise<void> {
    const rows: unknown[][] = [];
    for (const answerJudgement of answerJudgements) {
      if (answerJudgement.result.isCorrect) {
        continue;
      }
      const repeatedSameWrongAnswer = await this.hasRepeatedSameWrongAnswer(
        userId,
        answerJudgement.questionId,
        answerJudgement.result.submittedValues,
        executor
      );
      rows.push([
        userId,
        answerJudgement.questionId,
        null,
        inferWrongReasonType({
          questionType: answerJudgement.questionType,
          submittedAnswers: answerJudgement.result.submittedValues,
          correctAnswers: answerJudgement.result.referenceValues,
          elapsedSeconds: answerJudgement.elapsedSeconds,
          repeatedSameWrongAnswer,
        }),
        'SYSTEM_INFERRED',
      ]);
    }

    await executeBulkInsert(
      executor,
      'INSERT INTO wrong_reason_records (user_id, question_id, answer_record_id, reason_type, reason_source)',
      rows
    );
  }

  private async hasRepeatedSameWrongAnswer(
    userId: number,
    questionId: number,
    submittedAnswers: string[],
    executor: DbExecutor = this.pool
  ): Promise<boolean> {
    const rows = await queryRows(
      executor,
      `SELECT submitted_answer
       FROM answer_records
       WHERE user_id = ? AND question_id = ? AND is_correct = 0
       ORDER BY answered_at DESC, id DESC
       LIMIT 8`,
      [userId, questionId]
    );
    const sameWrongAnswerCount = rows.filter((row) => (
      answersHaveSameValues(parseJsonStringArray(row.submitted_answer), submittedAnswers)
    )).length;
    return sameWrongAnswerCount >= 2;
  }

  private async insertExamAnswers(examId: number, answerJudgements: ExamAnswerJudgement[], executor: DbExecutor = this.pool): Promise<void> {
    await executeBulkInsert(
      executor,
      'INSERT INTO exam_answers (exam_id, question_id, submitted_answer, is_correct, elapsed_seconds)',
      answerJudgements.map((answerJudgement) => [
        examId,
        answerJudgement.questionId,
        JSON.stringify(answerJudgement.result.submittedValues),
        answerJudgement.result.isCorrect ? 1 : 0,
        answerJudgement.elapsedSeconds,
      ])
    );
  }

  private async updateLearningStateFromAnswer(userId: number, questionId: number, executor: DbExecutor = this.pool): Promise<void> {
    const recentRows = await queryRows(
      executor,
      `SELECT is_correct
       FROM answer_records
       WHERE user_id = ? AND question_id = ?
       ORDER BY answered_at DESC, id DESC
       LIMIT ?`,
      [userId, questionId, MASTERED_CORRECT_STREAK]
    );
    const currentState = await this.getQuestionState(userId, questionId, executor);
    const nextReviewState = resolveReviewStateAfterAnswer({
      currentState,
      recentAnswerCorrectnessNewestFirst: recentRows.map((row) => Boolean(row.is_correct)),
      masteredCorrectStreak: MASTERED_CORRECT_STREAK,
      importantWrongThreshold: IMPORTANT_WRONG_THRESHOLD,
    });

    await executeStatement(
      executor,
      `UPDATE user_question_state
       SET mastery = ?, review_level = ?, next_review_at = ?, is_important = ?
       WHERE user_id = ? AND question_id = ?`,
      [
        nextReviewState.mastery,
        nextReviewState.reviewLevel,
        nextReviewState.nextReviewAt ? new Date(nextReviewState.nextReviewAt) : null,
        nextReviewState.isImportant ? 1 : 0,
        userId,
        questionId
      ]
    );
  }

  private async rebuildQuestionStatesFromAnswerHistory(
    userId: number,
    scope: QuestionBankScope,
    executor: DbExecutor = this.pool
  ): Promise<void> {
    const rows = await queryRows(
      executor,
      `SELECT ar.question_id, ar.is_correct, ar.answered_at
       FROM answer_records ar
       JOIN questions q ON q.id = ar.question_id
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       WHERE ar.user_id = ?
       ORDER BY ar.question_id ASC, ar.answered_at ASC, ar.id ASC`,
      [scope.questionBankExamId, userId]
    );
    const answerRowsByQuestion = new Map<number, AnswerHistoryRow[]>();
    for (const row of rows) {
      const questionId = Number(row.question_id);
      const answerRows = answerRowsByQuestion.get(questionId) ?? [];
      answerRows.push({
        questionId,
        isCorrect: Boolean(row.is_correct),
        answeredAt: row.answered_at instanceof Date ? row.answered_at : new Date(String(row.answered_at)),
      });
      answerRowsByQuestion.set(questionId, answerRows);
    }

    const questionIds = [...answerRowsByQuestion.keys()];
    await this.ensureQuestionStates(userId, questionIds, executor);
    for (const [questionId, answerRows] of answerRowsByQuestion) {
      const correctCount = answerRows.filter((answerRow) => answerRow.isCorrect).length;
      const wrongCount = countUnresolvedWrongAnswers(answerRows);
      const recentAnswerCorrectnessNewestFirst = answerRows
        .slice(-MASTERED_CORRECT_STREAK)
        .map((answerRow) => answerRow.isCorrect)
        .reverse();
      const currentState = {
        ...(await this.getQuestionState(userId, questionId, executor)),
        wrongCount,
      };
      const nextReviewState = resolveReviewStateAfterAnswer({
        currentState,
        recentAnswerCorrectnessNewestFirst,
        masteredCorrectStreak: MASTERED_CORRECT_STREAK,
        importantWrongThreshold: IMPORTANT_WRONG_THRESHOLD,
      });
      const lastAnsweredAt = answerRows.at(-1)?.answeredAt ?? null;

      await executeStatement(
        executor,
        `UPDATE user_question_state
         SET mastery = ?,
             review_level = ?,
             next_review_at = ?,
             is_important = ?,
             wrong_count = ?,
             correct_count = ?,
             answered_count = ?,
             last_answered_at = ?
         WHERE user_id = ? AND question_id = ?`,
        [
          nextReviewState.mastery,
          nextReviewState.reviewLevel,
          nextReviewState.nextReviewAt ? new Date(nextReviewState.nextReviewAt) : null,
          nextReviewState.isImportant ? 1 : 0,
          wrongCount,
          correctCount,
          answerRows.length,
          lastAnsweredAt,
          userId,
          questionId,
        ]
      );
    }
  }

  private async selectQuestionRows(input: SearchQuestionsInput, options: { limit: number; offset: number; orderBy: string }): Promise<DbRow[]> {
    const filters = this.buildQuestionFilterParts(input);
    return queryRows(
      this.pool,
      `SELECT q.*, b.exam_id AS bank_exam_id, c.name AS chapter_name, kp.name AS knowledge_point_name
       FROM questions q
       JOIN question_banks b ON b.id = q.bank_id
       JOIN chapters c ON c.id = q.chapter_id
       JOIN knowledge_points kp ON kp.id = q.knowledge_point_id
       LEFT JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?
       ${filters.whereSql}
       ORDER BY ${options.orderBy}
       LIMIT ? OFFSET ?`,
      [input.userId, ...filters.params, limitSqlNumber(options.limit), limitSqlNumber(options.offset)]
    );
  }

  private async selectPracticeQuestionIds(input: CreatePracticeInput, limit: number): Promise<number[]> {
    if (input.questionIds && input.questionIds.length > 0) {
      return this.selectExplicitPracticeQuestionIds(input, limit);
    }
    if (input.mode === 'sequential') {
      return this.selectSequentialPracticeQuestionIds(input, limit);
    }

    const filters = this.buildQuestionFilterParts(input);
    const orderBy = this.resolvePracticeOrderBy(input.mode);
    const rows = await queryRows(
      this.pool,
      `SELECT q.id
       FROM questions q
       JOIN question_banks b ON b.id = q.bank_id
       JOIN chapters c ON c.id = q.chapter_id
       JOIN knowledge_points kp ON kp.id = q.knowledge_point_id
       LEFT JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?
       ${filters.whereSql}
       ORDER BY ${orderBy}
       LIMIT ?`,
      [input.userId, ...filters.params, limitSqlNumber(limit)]
    );
    return rows.map((row) => Number(row.id));
  }

  private async selectExplicitPracticeQuestionIds(input: CreatePracticeInput, limit: number): Promise<number[]> {
    const uniqueQuestionIds = [...new Set(input.questionIds ?? [])].filter((questionId) => Number.isFinite(questionId));
    if (uniqueQuestionIds.length === 0) {
      return [];
    }
    const normalizedLimit = limitSqlNumber(limit);
    const placeholders = uniqueQuestionIds.map(() => '?').join(',');
    const filters = this.buildQuestionFilterParts(input);
    const rows = await queryRows(
      this.pool,
      `SELECT q.id
       FROM questions q
       JOIN question_banks b ON b.id = q.bank_id
       JOIN chapters c ON c.id = q.chapter_id
       JOIN knowledge_points kp ON kp.id = q.knowledge_point_id
       LEFT JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?
       ${filters.whereSql}
       ${filters.whereSql ? 'AND' : 'WHERE'} q.id IN (${placeholders})
       ORDER BY FIELD(q.id, ${placeholders})
       LIMIT ?`,
      [input.userId, ...filters.params, ...uniqueQuestionIds, ...uniqueQuestionIds, normalizedLimit]
    );
    return rows.map((row) => Number(row.id));
  }

  private async selectSequentialPracticeQuestionIds(input: CreatePracticeInput, limit: number): Promise<number[]> {
    const filters = this.buildQuestionFilterParts(input);
    const normalizedLimit = limitSqlNumber(limit);
    const rows = await queryRows(
      this.pool,
      `SELECT q.id
       FROM questions q
       JOIN question_banks b ON b.id = q.bank_id
       JOIN chapters c ON c.id = q.chapter_id
       JOIN knowledge_points kp ON kp.id = q.knowledge_point_id
       LEFT JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?
       ${filters.whereSql}
       ORDER BY ${SQL_SEQUENTIAL_PRACTICE_QUESTION_ORDER}
       LIMIT ?`,
      [input.userId, ...filters.params, normalizedLimit]
    );
    return rows.map((row) => Number(row.id));
  }

  private buildQuestionFilterParts(input: SearchQuestionsInput | CreatePracticeInput): { whereSql: string; params: unknown[] } {
    const whereClauses: string[] = [];
    const params: unknown[] = [];

    if ('questionId' in input && input.questionId) {
      whereClauses.push('q.id = ?');
      params.push(input.questionId);
    }
    if ('questionNumber' in input && input.questionNumber) {
      whereClauses.push('q.question_number = ?');
      params.push(input.questionNumber);
    }
    whereClauses.push('b.exam_id = ?');
    params.push(input.questionBankExamId);
    if (input.chapter) {
      whereClauses.push('c.name = ?');
      params.push(input.chapter);
    }
    if (input.knowledgePoint) {
      whereClauses.push('kp.name = ?');
      params.push(input.knowledgePoint);
    }
    if (input.type) {
      whereClauses.push('q.type = ?');
      params.push(input.type);
    }
    if (input.difficulty) {
      whereClauses.push('q.difficulty = ?');
      params.push(input.difficulty);
    }
    if ('source' in input && input.source) {
      whereClauses.push('q.source_type = ?');
      params.push(input.source);
    }
    if (input.tag) {
      whereClauses.push(tagExistsSql());
      params.push(input.tag);
    }
    if (input.keyword) {
      const keywordPattern = `%${escapeSqlLike(input.keyword.toLocaleLowerCase())}%`;
      whereClauses.push(`(
        LOWER(q.question_text) LIKE ? ESCAPE '\\\\'
        OR LOWER(q.explanation) LIKE ? ESCAPE '\\\\'
        OR LOWER(q.reference_answer) LIKE ? ESCAPE '\\\\'
        OR LOWER(c.name) LIKE ? ESCAPE '\\\\'
        OR LOWER(kp.name) LIKE ? ESCAPE '\\\\'
        OR LOWER(q.source_type) LIKE ? ESCAPE '\\\\'
        OR EXISTS (
          SELECT 1
          FROM question_tag_map keyword_qtm
          JOIN question_tags keyword_qt ON keyword_qt.id = keyword_qtm.tag_id
          WHERE keyword_qtm.question_id = q.id AND LOWER(keyword_qt.name) LIKE ? ESCAPE '\\\\'
        )
      )`);
      params.push(keywordPattern, keywordPattern, keywordPattern, keywordPattern, keywordPattern, keywordPattern, keywordPattern);
    }

    if ('scope' in input && input.scope) {
      this.addQuestionScopeFilter(input.scope, whereClauses);
    }
    if ('mode' in input) {
      whereClauses.push(scoredQuestionEligibilitySql());
      params.push(...EXCLUDED_SCORED_QUESTION_TAGS);
      this.addPracticeModeFilter(input, whereClauses);
    }
    if ('skipMastered' in input && input.skipMastered) {
      whereClauses.push("COALESCE(uqs.mastery, '') <> '掌握'");
    }

    return {
      whereSql: whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '',
      params,
    };
  }

  private addQuestionScopeFilter(scope: NonNullable<SearchQuestionsInput['scope']>, whereClauses: string[]): void {
    if (scope === 'wrong') {
      whereClauses.push('COALESCE(uqs.wrong_count, 0) > 0');
    }
    if (scope === 'favorite') {
      whereClauses.push('COALESCE(uqs.is_favorite, 0) = 1');
    }
    if (scope === 'unattempted') {
      whereClauses.push('COALESCE(uqs.answered_count, 0) = 0');
    }
    if (scope === 'highFrequency') {
      whereClauses.push(highFrequencyExistsSql());
    }
    if (scope === 'highFrequencyWrong') {
      whereClauses.push(`${highFrequencyExistsSql()} AND COALESCE(uqs.wrong_count, 0) > 0`);
    }
    if (scope === 'reviewDue') {
      whereClauses.push('uqs.next_review_at IS NOT NULL AND uqs.next_review_at <= NOW()');
    }
    if (scope === 'reviewSoon') {
      whereClauses.push('uqs.next_review_at IS NOT NULL AND uqs.next_review_at > NOW() AND uqs.next_review_at <= DATE_ADD(NOW(), INTERVAL 1 DAY)');
    }
    if (scope === 'cramPack') {
      whereClauses.push(cramPackWhereSql());
    }
  }

  private addPracticeModeFilter(input: CreatePracticeInput, whereClauses: string[]): void {
    if (input.mode === 'wrong') {
      whereClauses.push('COALESCE(uqs.wrong_count, 0) > 0');
    }
    if (input.mode === 'favorite') {
      whereClauses.push('COALESCE(uqs.is_favorite, 0) = 1');
    }
    if (input.mode === 'unattempted') {
      whereClauses.push('COALESCE(uqs.answered_count, 0) = 0');
    }
    if (input.mode === 'highFrequency') {
      whereClauses.push(highFrequencyExistsSql());
    }
    if (input.mode === 'highFrequencyWrong') {
      whereClauses.push(`${highFrequencyExistsSql()} AND COALESCE(uqs.wrong_count, 0) > 0`);
    }
    if (input.mode === 'reviewDue') {
      whereClauses.push('uqs.next_review_at IS NOT NULL AND uqs.next_review_at <= NOW()');
    }
    if (input.mode === 'reviewSoon') {
      whereClauses.push('uqs.next_review_at IS NOT NULL AND uqs.next_review_at > NOW() AND uqs.next_review_at <= DATE_ADD(NOW(), INTERVAL 1 DAY)');
    }
    if (input.mode === 'cramPack') {
      whereClauses.push(cramPackWhereSql());
    }
    if (input.mode === 'repeat') {
      whereClauses.push("COALESCE(uqs.mastery, '') <> '掌握'");
    }
  }

  private resolvePracticeOrderBy(mode: PracticeMode): string {
    if (mode === 'random' || mode === 'highFrequency' || mode === 'highFrequencyWrong' || mode === 'reviewDue' || mode === 'reviewSoon') {
      return SQL_RANDOM_QUESTION_ORDER;
    }
    if (mode === 'cramPack') {
      return SQL_CRAM_PACK_PRIORITY_ORDER;
    }
    return SQL_ASCENDING_QUESTION_ORDER;
  }

  private invalidateUserCaches(userId: number): void {
    this.categoriesCache.delete(getUserCacheKey('categories', userId, ACTIVE_PRODUCT_CONTEXT.questionBankExamId));
    this.statsCache.delete(getUserCacheKey('stats', userId, ACTIVE_PRODUCT_CONTEXT.questionBankExamId));
  }

  private clearUserCaches(): void {
    this.categoriesCache.clear();
    this.statsCache.clear();
  }

  private async getQuestionsByIdsForUser(
    userId: number,
    questionIds: number[],
    scope?: QuestionBankScope
  ): Promise<Map<number, StudyQuestion>> {
    if (questionIds.length === 0) {
      return new Map();
    }
    const placeholders = questionIds.map(() => '?').join(',');
    const rows = await queryRows(
      this.pool,
      `SELECT q.*, b.exam_id AS bank_exam_id, c.name AS chapter_name, kp.name AS knowledge_point_name
       FROM questions q
       JOIN question_banks b ON b.id = q.bank_id
       JOIN chapters c ON c.id = q.chapter_id
       JOIN knowledge_points kp ON kp.id = q.knowledge_point_id
       WHERE q.id IN (${placeholders})
       ${scope ? 'AND b.exam_id = ?' : ''}`,
      scope ? [...questionIds, scope.questionBankExamId] : questionIds
    );
    const hydratedQuestions = await this.hydrateQuestions(userId, rows);
    return new Map(hydratedQuestions.map((question) => [question.id, question]));
  }

  private async loadTodayReviewPlanCandidates(
    userId: number,
    scope: QuestionBankScope
  ): Promise<ReviewPlanQuestionCandidate[]> {
    const rows = await queryRows(
      this.pool,
      `SELECT q.*, b.exam_id AS bank_exam_id, c.name AS chapter_name, kp.name AS knowledge_point_name,
              COALESCE(answer_stats.total_wrong_count, 0) AS total_wrong_count,
              answer_stats.last_wrong_at,
              answer_stats.last_correct_at
       FROM questions q
       JOIN question_banks b ON b.id = q.bank_id
       JOIN chapters c ON c.id = q.chapter_id
       JOIN knowledge_points kp ON kp.id = q.knowledge_point_id
       LEFT JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?
       LEFT JOIN (
         SELECT question_id,
                SUM(CASE WHEN is_correct = 0 THEN 1 ELSE 0 END) AS total_wrong_count,
                MAX(CASE WHEN is_correct = 0 THEN answered_at ELSE NULL END) AS last_wrong_at,
                MAX(CASE WHEN is_correct = 1 THEN answered_at ELSE NULL END) AS last_correct_at
         FROM answer_records
         WHERE user_id = ?
         GROUP BY question_id
       ) answer_stats ON answer_stats.question_id = q.id
       WHERE b.exam_id = ?
         AND (COALESCE(answer_stats.total_wrong_count, 0) > 0
          OR COALESCE(uqs.wrong_count, 0) > 0
          OR COALESCE(uqs.is_important, 0) = 1
          OR uqs.mastery IN ('不会', '模糊', '掌握')
          OR uqs.next_review_at IS NOT NULL
          OR ${highFrequencyExistsSql()})
       ORDER BY q.question_number ASC`,
      [userId, userId, scope.questionBankExamId]
    );
    const rowsByQuestionId = new Map(rows.map((row) => [Number(row.id), row]));
    const questions = await this.hydrateQuestions(userId, rows);
    return questions.map((question) => {
      const row = rowsByQuestionId.get(question.id) ?? {};
      return {
        question,
        totalWrongCount: Number(row.total_wrong_count ?? 0),
        lastWrongAt: row.last_wrong_at ? dateToIso(row.last_wrong_at) : null,
        lastCorrectAt: row.last_correct_at ? dateToIso(row.last_correct_at) : null,
      };
    });
  }

  private async hydrateQuestions(userId: number, questionRows: DbRow[]): Promise<StudyQuestion[]> {
    const questionIds = questionRows.map((row) => Number(row.id));
    const imagesByQuestion = await this.loadImages(questionIds);
    const optionsByQuestion = await this.loadOptions(questionIds, imagesByQuestion);
    const tagsByQuestion = await this.loadTags(questionIds);
    const statesByQuestion = await this.loadStates(userId, questionIds);

    return questionRows.map((row) => {
      const questionId = Number(row.id);
        return {
          id: questionId,
          questionBankExamId: Number(row.bank_exam_id ?? 0),
          questionNumber: Number(row.question_number),
        type: String(row.type) as Question['type'],
        question: String(row.question_text),
        questionHtml: String(row.question_html),
        options: optionsByQuestion.get(questionId) ?? [],
        referenceAnswer: String(row.reference_answer),
        answerText: String(row.answer_text),
        answerHtml: String(row.answer_html),
        explanation: String(row.explanation),
        explanationHtml: String(row.explanation_html),
        answerConstraint: row.answer_constraint ? String(row.answer_constraint) : null,
        images: imagesByQuestion.get(questionId) ?? [],
        chapter: String(row.chapter_name),
        knowledgePoint: String(row.knowledge_point_name),
        difficulty: String(row.difficulty),
        source: String(row.source_type ?? '章节题'),
        tags: tagsByQuestion.get(questionId) ?? [],
        state: statesByQuestion.get(questionId) ?? createDefaultState(questionId)
      };
    });
  }

  private async loadOptions(questionIds: number[], imagesByQuestion: Map<number, QuestionImage[]>): Promise<Map<number, QuestionOption[]>> {
    const optionsByQuestion = new Map<number, QuestionOption[]>();
    if (questionIds.length === 0) {
      return optionsByQuestion;
    }
    const rows = await queryRows(
      this.pool,
      `SELECT question_id, option_key, option_text, option_html, is_reference
       FROM question_options
       WHERE question_id IN (${questionIds.map(() => '?').join(',')})
       ORDER BY sort_order ASC`,
      questionIds
    );
    for (const row of rows) {
      const questionId = Number(row.question_id);
      const options = optionsByQuestion.get(questionId) ?? [];
      options.push({
        key: String(row.option_key),
        text: String(row.option_text),
        html: String(row.option_html),
        isReference: Boolean(row.is_reference),
        images: getOptionImages(imagesByQuestion.get(questionId) ?? [], String(row.option_key))
      });
      optionsByQuestion.set(questionId, options);
    }
    return optionsByQuestion;
  }

  private async loadImages(questionIds: number[]): Promise<Map<number, QuestionImage[]>> {
    const imagesByQuestion = new Map<number, QuestionImage[]>();
    if (questionIds.length === 0) {
      return imagesByQuestion;
    }
    const rows = await queryRows(
      this.pool,
      `SELECT question_id, field_name, url, relative_path, local_path, public_path
       FROM question_images
       WHERE question_id IN (${questionIds.map(() => '?').join(',')})
       ORDER BY id ASC`,
      questionIds
    );
    for (const row of rows) {
      const questionId = Number(row.question_id);
      const images = imagesByQuestion.get(questionId) ?? [];
      images.push({
        field: String(row.field_name),
        url: String(row.url),
        relativePath: String(row.relative_path),
        localPath: String(row.local_path ?? ''),
        publicPath: String(row.public_path)
      });
      imagesByQuestion.set(questionId, images);
    }
    return imagesByQuestion;
  }

  private async loadTags(questionIds: number[]): Promise<Map<number, string[]>> {
    const tagsByQuestion = new Map<number, string[]>();
    if (questionIds.length === 0) {
      return tagsByQuestion;
    }
    const rows = await queryRows(
      this.pool,
      `SELECT qtm.question_id, qt.name
       FROM question_tag_map qtm
       JOIN question_tags qt ON qt.id = qtm.tag_id
       WHERE qtm.question_id IN (${questionIds.map(() => '?').join(',')})
       ORDER BY qt.name ASC`,
      questionIds
    );
    for (const row of rows) {
      const questionId = Number(row.question_id);
      const tags = tagsByQuestion.get(questionId) ?? [];
      tags.push(String(row.name));
      tagsByQuestion.set(questionId, tags);
    }
    return tagsByQuestion;
  }

  private async loadStates(userId: number, questionIds: number[]): Promise<Map<number, QuestionState>> {
    const statesByQuestion = new Map<number, QuestionState>();
    if (questionIds.length === 0) {
      return statesByQuestion;
    }
    const rows = await queryRows(
      this.pool,
      `SELECT question_id, is_favorite, is_important, mastery, review_level, next_review_at, wrong_count, correct_count, answered_count, last_answered_at
       FROM user_question_state
       WHERE user_id = ? AND question_id IN (${questionIds.map(() => '?').join(',')})`,
      [userId, ...questionIds]
    );
    for (const row of rows) {
      const questionId = Number(row.question_id);
      statesByQuestion.set(questionId, {
        questionId,
        isFavorite: Boolean(row.is_favorite),
        isImportant: Boolean(row.is_important),
        mastery: row.mastery ? String(row.mastery) as MasteryState : null,
        reviewLevel: Number(row.review_level ?? 0),
        nextReviewAt: row.next_review_at ? dateToIso(row.next_review_at) : null,
        wrongCount: Number(row.wrong_count),
        correctCount: Number(row.correct_count),
        answeredCount: Number(row.answered_count),
        lastAnsweredAt: row.last_answered_at ? dateToIso(row.last_answered_at) : null
      });
    }
    return statesByQuestion;
  }

  private async ensureQuestionState(userId: number, questionId: number, executor: DbExecutor = this.pool): Promise<void> {
    await this.ensureQuestionStates(userId, [questionId], executor);
  }

  private async ensureQuestionStates(userId: number, questionIds: number[], executor: DbExecutor = this.pool): Promise<void> {
    const uniqueQuestionIds = [...new Set(questionIds)].filter((questionId) => Number.isFinite(questionId));
    await executeBulkInsert(
      executor,
      `INSERT IGNORE INTO user_question_state
       (user_id, question_id, is_favorite, is_important, mastery, review_level, next_review_at, wrong_count, correct_count, answered_count)`,
      uniqueQuestionIds.map((questionId) => [userId, questionId, 0, 0, null, 0, null, 0, 0, 0])
    );
  }

  private async getQuestionState(userId: number, questionId: number, executor: DbExecutor = this.pool): Promise<QuestionState> {
    const rows = await queryRows(
      executor,
      `SELECT question_id, is_favorite, is_important, mastery, review_level, next_review_at, wrong_count, correct_count, answered_count, last_answered_at
       FROM user_question_state
       WHERE user_id = ? AND question_id = ?`,
      [userId, questionId]
    );
    const row = rows[0];
    if (!row) {
      return createDefaultState(questionId);
    }

    return {
      questionId,
      isFavorite: Boolean(row.is_favorite),
      isImportant: Boolean(row.is_important),
      mastery: row.mastery ? String(row.mastery) as MasteryState : null,
      reviewLevel: Number(row.review_level ?? 0),
      nextReviewAt: row.next_review_at ? dateToIso(row.next_review_at) : null,
      wrongCount: Number(row.wrong_count),
      correctCount: Number(row.correct_count),
      answeredCount: Number(row.answered_count),
      lastAnsweredAt: row.last_answered_at ? dateToIso(row.last_answered_at) : null
    };
  }

  private async buildChapterAccuracy(userId: number, scope: QuestionBankScope): Promise<StudyStats['chapterAccuracy']> {
    const rows = await queryRows(
      this.pool,
      `SELECT c.name AS chapter, COUNT(*) AS answered, SUM(ar.is_correct) AS correct_count
       FROM answer_records ar
       JOIN questions q ON q.id = ar.question_id
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       JOIN chapters c ON c.id = q.chapter_id
       WHERE ar.user_id = ?
       GROUP BY c.name
       ORDER BY answered DESC`,
      [scope.questionBankExamId, userId]
    );

    return rows.map((row) => ({
      chapter: String(row.chapter),
      answered: Number(row.answered),
      correctRate: toRate(Number(row.correct_count ?? 0), Number(row.answered))
    }));
  }

  private async buildDailyAnswerTrend(userId: number, scope: QuestionBankScope): Promise<StudyStats['dailyAnswerTrend']> {
    const rows = await queryRows(
      this.pool,
      `SELECT DATE(answered_at) AS answer_date,
              COUNT(*) AS answered,
              COALESCE(SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END), 0) AS correct_count
       FROM answer_records ar
       JOIN questions q ON q.id = ar.question_id
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       WHERE ar.user_id = ? AND ar.answered_at >= DATE_SUB(CURRENT_DATE, INTERVAL ${DAILY_ANSWER_TREND_DAYS - 1} DAY)
       GROUP BY DATE(ar.answered_at)
       ORDER BY answer_date ASC`,
      [scope.questionBankExamId, userId]
    );
    const answerCountByDate = new Map(
      rows.map((row) => [
        formatDateKey(row.answer_date),
        {
          answered: Number(row.answered ?? 0),
          correct: Number(row.correct_count ?? 0),
        },
      ])
    );

    return createRecentDateKeys(DAILY_ANSWER_TREND_DAYS).map((date) => {
      const dailyStats = answerCountByDate.get(date) ?? { answered: 0, correct: 0 };
      return {
        date,
        answered: dailyStats.answered,
        correct: dailyStats.correct,
        correctRate: toRate(dailyStats.correct, dailyStats.answered),
      };
    });
  }

  private async buildKnowledgePointMastery(userId: number, scope: QuestionBankScope): Promise<StudyStats['knowledgePointMastery']> {
    const rows = await queryRows(
      this.pool,
      `SELECT kp.name AS knowledge_point,
              COUNT(q.id) AS total_count,
              COALESCE(SUM(CASE WHEN COALESCE(uqs.answered_count, 0) > 0 THEN 1 ELSE 0 END), 0) AS answered_question_count,
              COALESCE(SUM(COALESCE(uqs.answered_count, 0)), 0) AS answered_count,
              COALESCE(SUM(COALESCE(uqs.correct_count, 0)), 0) AS correct_count,
              COALESCE(SUM(CASE WHEN uqs.mastery = '掌握' THEN 1 ELSE 0 END), 0) AS mastered_count,
              COALESCE(SUM(CASE WHEN COALESCE(uqs.wrong_count, 0) > 0 OR uqs.mastery = '不会' THEN 1 ELSE 0 END), 0) AS weak_count
       FROM questions q
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       JOIN knowledge_points kp ON kp.id = q.knowledge_point_id
       LEFT JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?
       GROUP BY kp.id, kp.name
       ORDER BY weak_count DESC, answered_question_count DESC, kp.name ASC
       LIMIT ${KNOWLEDGE_MASTERY_LIMIT}`,
      [scope.questionBankExamId, userId]
    );

    return rows.map((row) => {
      const totalCount = Number(row.total_count ?? 0);
      const answeredCount = Number(row.answered_count ?? 0);
      const correctCount = Number(row.correct_count ?? 0);
      const masteredCount = Number(row.mastered_count ?? 0);
      return {
        knowledgePoint: String(row.knowledge_point),
        totalCount,
        answeredQuestionCount: Number(row.answered_question_count ?? 0),
        answeredCount,
        correctRate: toRate(correctCount, answeredCount),
        masteryRate: toRate(masteredCount, totalCount),
        masteredCount,
        weakCount: Number(row.weak_count ?? 0),
      };
    });
  }

  private async buildWeakKnowledgePoints(userId: number, scope: QuestionBankScope): Promise<StudyStats['weakKnowledgePoints']> {
    const rows = await queryRows(
      this.pool,
      `SELECT kp.name AS knowledge_point, COUNT(*) AS answered, SUM(CASE WHEN ar.is_correct = 0 THEN 1 ELSE 0 END) AS wrong_count
       FROM answer_records ar
       JOIN questions q ON q.id = ar.question_id
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
       JOIN knowledge_points kp ON kp.id = q.knowledge_point_id
       WHERE ar.user_id = ?
       GROUP BY kp.name
       HAVING wrong_count > 0
       ORDER BY wrong_count DESC, answered DESC
       LIMIT 8`,
      [scope.questionBankExamId, userId]
    );

    return rows.map((row) => ({
      knowledgePoint: String(row.knowledge_point),
      wrongCount: Number(row.wrong_count),
      answered: Number(row.answered)
    }));
  }

  private async buildWeakTrainingRecommendations(
    userId: number,
    scope: QuestionBankScope
  ): Promise<StudyStats['weakTrainingRecommendations']> {
    const [chapterRows, typeRows, knowledgePointRows, wrongReviewRows] = await Promise.all([
      queryRows(
        this.pool,
        `SELECT target, answered_count, correct_count, wrong_count, wrong_question_count
         FROM (
           SELECT c.name AS target,
                  COUNT(*) AS answered_count,
                  COALESCE(SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END), 0) AS correct_count,
                  COALESCE(SUM(CASE WHEN ar.is_correct = 0 THEN 1 ELSE 0 END), 0) AS wrong_count,
                  COUNT(DISTINCT CASE WHEN ar.is_correct = 0 THEN q.id END) AS wrong_question_count
           FROM answer_records ar
           JOIN questions q ON q.id = ar.question_id
           JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
           JOIN chapters c ON c.id = q.chapter_id
           WHERE ar.user_id = ?
           GROUP BY c.name
         ) source_stats
         WHERE wrong_count > 0
         ORDER BY (wrong_count / NULLIF(answered_count, 0)) DESC, wrong_count DESC, answered_count DESC
         LIMIT ${WEAK_TRAINING_SOURCE_LIMIT}`,
        [scope.questionBankExamId, userId]
      ),
      queryRows(
        this.pool,
        `SELECT target, answered_count, correct_count, wrong_count, wrong_question_count
         FROM (
           SELECT q.type AS target,
                  COUNT(*) AS answered_count,
                  COALESCE(SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END), 0) AS correct_count,
                  COALESCE(SUM(CASE WHEN ar.is_correct = 0 THEN 1 ELSE 0 END), 0) AS wrong_count,
                  COUNT(DISTINCT CASE WHEN ar.is_correct = 0 THEN q.id END) AS wrong_question_count
           FROM answer_records ar
           JOIN questions q ON q.id = ar.question_id
           JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
           WHERE ar.user_id = ?
           GROUP BY q.type
         ) source_stats
         WHERE wrong_count > 0
         ORDER BY (wrong_count / NULLIF(answered_count, 0)) DESC, wrong_count DESC, answered_count DESC
         LIMIT ${WEAK_TRAINING_SOURCE_LIMIT}`,
        [scope.questionBankExamId, userId]
      ),
      queryRows(
        this.pool,
        `SELECT target, answered_count, correct_count, wrong_count, wrong_question_count
         FROM (
           SELECT kp.name AS target,
                  COUNT(*) AS answered_count,
                  COALESCE(SUM(CASE WHEN ar.is_correct = 1 THEN 1 ELSE 0 END), 0) AS correct_count,
                  COALESCE(SUM(CASE WHEN ar.is_correct = 0 THEN 1 ELSE 0 END), 0) AS wrong_count,
                  COUNT(DISTINCT CASE WHEN ar.is_correct = 0 THEN q.id END) AS wrong_question_count
           FROM answer_records ar
           JOIN questions q ON q.id = ar.question_id
           JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
           JOIN knowledge_points kp ON kp.id = q.knowledge_point_id
           WHERE ar.user_id = ?
           GROUP BY kp.name
         ) source_stats
         WHERE wrong_count > 0
         ORDER BY (wrong_count / NULLIF(answered_count, 0)) DESC, wrong_count DESC, answered_count DESC
         LIMIT ${WEAK_TRAINING_SOURCE_LIMIT}`,
        [scope.questionBankExamId, userId]
      ),
      queryRows(
        this.pool,
        `SELECT COUNT(*) AS wrong_question_count,
                COALESCE(SUM(wrong_count), 0) AS wrong_count,
                COALESCE(SUM(answered_count), 0) AS answered_count
         FROM user_question_state uqs
         JOIN questions q ON q.id = uqs.question_id
         JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?
         WHERE uqs.user_id = ? AND uqs.wrong_count > 0`,
        [scope.questionBankExamId, userId]
      ),
    ]);
    const sourceStats: WeakTrainingSourceStats[] = [
      ...chapterRows.map((row) => createWeakTrainingSourceStat('chapter', row)),
      ...typeRows.map((row) => createWeakTrainingSourceStat('type', row)),
      ...knowledgePointRows.map((row) => createWeakTrainingSourceStat('knowledgePoint', row)),
    ];
    const wrongReviewRow = wrongReviewRows[0];
    if (wrongReviewRow) {
      sourceStats.push({
        kind: 'wrongReview',
        target: '错题本',
        answeredCount: Number(wrongReviewRow.answered_count ?? 0),
        correctCount: 0,
        wrongCount: Number(wrongReviewRow.wrong_count ?? 0),
        wrongQuestionCount: Number(wrongReviewRow.wrong_question_count ?? 0),
      });
    }

    return buildWeakTrainingRecommendations(sourceStats);
  }

  private async buildExamTrend(userId: number, scope: QuestionBankScope): Promise<StudyStats['examTrend']> {
    const rows = await queryRows(
      this.pool,
      `SELECT id, score, elapsed_seconds, submitted_at
       FROM exam_sessions es
       WHERE es.user_id = ? AND es.submitted_at IS NOT NULL
         AND ${examSessionQuestionBankScopeSql('es')}
       ORDER BY es.submitted_at ASC`,
      [userId, scope.questionBankExamId, scope.questionBankExamId]
    );

    return rows.map((row) => ({
      examId: Number(row.id),
      score: Number(row.score),
      elapsedSeconds: Number(row.elapsed_seconds ?? 0),
      ...calculateExamTrendRanking(row, rows),
      submittedAt: dateToIso(row.submitted_at)
    }));
  }

  private async buildExamRanking(
    userId: number,
    questionBankExamId: number,
    score: number,
    elapsedSeconds: number,
    executor: DbExecutor = this.pool
  ): Promise<Pick<ExamReport, 'rank' | 'totalAttempts' | 'percentile'>> {
    const rows = await queryRows(
      executor,
      `SELECT COUNT(*) AS total_attempts,
              COALESCE(SUM(CASE WHEN score > ? OR (score = ? AND elapsed_seconds > 0 AND elapsed_seconds < ?) THEN 1 ELSE 0 END), 0) AS better_attempts
       FROM exam_sessions es
       WHERE es.user_id = ? AND es.submitted_at IS NOT NULL
         AND ${examSessionQuestionBankScopeSql('es')}`,
      [score, score, elapsedSeconds, userId, questionBankExamId, questionBankExamId]
    );
    const rankingRow = rows[0];
    const totalAttempts = Math.max(0, Number(rankingRow?.total_attempts ?? 0));
    const betterAttempts = Math.max(0, Number(rankingRow?.better_attempts ?? 0));
    if (totalAttempts === 0) {
      return createDefaultExamRanking();
    }

    const rank = Math.min(totalAttempts, betterAttempts + 1);
    return {
      rank,
      totalAttempts,
      percentile: Math.round(((totalAttempts - rank + 1) / totalAttempts) * 100),
    };
  }

  private async ensureChapter(chapterName: string, executor: DbExecutor = this.pool): Promise<number> {
    await executeStatement(executor, 'INSERT IGNORE INTO chapters (name) VALUES (?)', [chapterName]);
    const rows = await queryRows(executor, 'SELECT id FROM chapters WHERE name = ? LIMIT 1', [chapterName]);
    return Number(rows[0]?.id);
  }

  private async ensureKnowledgePoint(chapterId: number, knowledgePointName: string, executor: DbExecutor = this.pool): Promise<number> {
    await executeStatement(executor, 'INSERT IGNORE INTO knowledge_points (chapter_id, name) VALUES (?, ?)', [chapterId, knowledgePointName]);
    const rows = await queryRows(
      executor,
      'SELECT id FROM knowledge_points WHERE chapter_id = ? AND name = ? LIMIT 1',
      [chapterId, knowledgePointName]
    );
    return Number(rows[0]?.id);
  }

  private async replaceQuestionTags(questionId: number, tags: string[], executor: DbExecutor = this.pool): Promise<void> {
    const normalizedTags = [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))];
    if (normalizedTags.length === 0) {
      return;
    }

    await executeBulkInsert(
      executor,
      'INSERT IGNORE INTO question_tags (name)',
      normalizedTags.map((tag) => [tag])
    );
    const rows = await queryRows(
      executor,
      `SELECT id, name FROM question_tags WHERE name IN (${normalizedTags.map(() => '?').join(',')})`,
      normalizedTags
    );
    const tagMapRows = rows
      .map((row) => [questionId, Number(row.id)])
      .filter((row) => Number.isFinite(row[1]));
    await executeBulkInsert(
      executor,
      'INSERT IGNORE INTO question_tag_map (question_id, tag_id)',
      tagMapRows
    );
  }

  private async addInteraction(
    tableName: 'question_notes' | 'question_feedback' | 'question_comments',
    input: { userId: number; questionId: number; content: string }
  ): Promise<QuestionInteraction> {
    const [result] = await this.pool.execute<ResultSetHeader>(
      `INSERT INTO ${tableName} (user_id, question_id, content) VALUES (?, ?, ?)`,
      [input.userId, input.questionId, input.content]
    );
    const rows = await queryRows(this.pool, `SELECT id, user_id, question_id, content, created_at FROM ${tableName} WHERE id = ?`, [result.insertId]);
    return mapInteraction(rows[0]!);
  }

  private async getInteractions(
    tableName: 'question_notes' | 'question_feedback' | 'question_comments',
    userId: number,
    questionId: number
  ): Promise<QuestionInteraction[]> {
    const rows = await queryRows(
      this.pool,
      `SELECT id, user_id, question_id, content, created_at FROM ${tableName}
       WHERE user_id = ? AND question_id = ?
       ORDER BY created_at DESC, id DESC`,
      [userId, questionId]
    );
    return rows.map(mapInteraction);
  }

  private async getTotalQuestionCount(scope: QuestionBankScope): Promise<number> {
    const rows = await queryRows(
      this.pool,
      `SELECT COUNT(*) AS count_value
       FROM questions q
       JOIN question_banks qb ON qb.id = q.bank_id AND qb.exam_id = ?`,
      [scope.questionBankExamId]
    );
    return Math.max(1, Number(rows[0]?.count_value ?? 0));
  }

  private async resolveQuestionBankId(scope: QuestionBankScope): Promise<number> {
    const rows = await queryRows(
      this.pool,
      'SELECT id FROM question_banks WHERE exam_id = ? LIMIT 1',
      [scope.questionBankExamId]
    );
    const questionBankId = Number(rows[0]?.id);
    if (!Number.isSafeInteger(questionBankId) || questionBankId <= 0) {
      throw new BadRequestError(QUESTION_BANK_NOT_FOUND_ERROR_MESSAGE);
    }
    return questionBankId;
  }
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

function mapUserProfileSettings(row: DbRow): UserProfileSettings {
  const defaultSettings = createDefaultUserProfileSettings();
  return {
    displayName: String(row.display_name ?? defaultSettings.displayName),
    bio: String(row.bio ?? defaultSettings.bio),
    defaultPracticeMode: parseUserProfilePracticeMode(row.default_practice_mode),
    defaultPracticeRunMode: parsePracticeRunMode(row.default_practice_run_mode),
    defaultBatchSize: clampInteger(row.default_batch_size, 1, PRACTICE_LIMITS.MAX_ALLOWED, defaultSettings.defaultBatchSize),
    skipMasteredByDefault: toBoolean(row.skip_mastered_by_default),
    autoAdvanceOnCorrect: toBoolean(row.auto_advance_on_correct),
    revealAnswerOnWrong: row.reveal_answer_on_wrong === undefined ? defaultSettings.revealAnswerOnWrong : toBoolean(row.reveal_answer_on_wrong),
    dailyStudyMinutes: clampInteger(row.daily_study_minutes, USER_PROFILE_CONSTANTS.MIN_DAILY_STUDY_MINUTES, USER_PROFILE_CONSTANTS.MAX_DAILY_STUDY_MINUTES, defaultSettings.dailyStudyMinutes),
    reviewTaskIntensity: parseReviewTaskIntensity(row.review_task_intensity),
    reviewStudyMode: parseReviewStudyMode(row.review_study_mode),
    defaultExamQuestionCount: clampInteger(row.default_exam_question_count, EXAM_CONSTANTS.MIN_QUESTION_COUNT, EXAM_CONSTANTS.MAX_QUESTION_COUNT, defaultSettings.defaultExamQuestionCount),
    defaultExamDurationMinutes: clampInteger(row.default_exam_duration_minutes, 1, EXAM_CONSTANTS.MAX_DURATION_MINUTES, defaultSettings.defaultExamDurationMinutes),
    enableDailyReminder: row.enable_daily_reminder === undefined ? defaultSettings.enableDailyReminder : toBoolean(row.enable_daily_reminder),
    updatedAt: dateToIso(row.updated_at ?? new Date()),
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

function createWeakTrainingSourceStat(kind: WeakTrainingSourceStats['kind'], row: DbRow): WeakTrainingSourceStats {
  return {
    kind,
    target: String(row.target ?? ''),
    answeredCount: Number(row.answered_count ?? 0),
    correctCount: Number(row.correct_count ?? 0),
    wrongCount: Number(row.wrong_count ?? 0),
    wrongQuestionCount: Number(row.wrong_question_count ?? 0),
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

function toBoolean(value: unknown): boolean {
  return value === true || value === 1 || value === '1';
}

function tagExistsSql(): string {
  return `EXISTS (
    SELECT 1
    FROM question_tag_map tag_filter_qtm
    JOIN question_tags tag_filter_qt ON tag_filter_qt.id = tag_filter_qtm.tag_id
    WHERE tag_filter_qtm.question_id = q.id AND tag_filter_qt.name = ?
  )`;
}

function scoredQuestionEligibilitySql(): string {
  return `NOT EXISTS (
    SELECT 1
    FROM question_tag_map scored_qtm
    JOIN question_tags scored_qt ON scored_qt.id = scored_qtm.tag_id
    WHERE scored_qtm.question_id = q.id
      AND scored_qt.name IN (${EXCLUDED_SCORED_QUESTION_TAGS.map(() => '?').join(', ')})
  )`;
}

function examSessionQuestionBankScopeSql(examSessionAlias: 'es'): string {
  return `EXISTS (
    SELECT 1
    FROM JSON_TABLE(
      ${examSessionAlias}.question_ids,
      '$[*]' COLUMNS (question_id BIGINT PATH '$')
    ) scoped_exam_question
    JOIN questions scoped_q ON scoped_q.id = scoped_exam_question.question_id
    JOIN question_banks scoped_qb ON scoped_qb.id = scoped_q.bank_id AND scoped_qb.exam_id = ?
  ) AND NOT EXISTS (
    SELECT 1
    FROM JSON_TABLE(
      ${examSessionAlias}.question_ids,
      '$[*]' COLUMNS (question_id BIGINT PATH '$')
    ) other_exam_question
    JOIN questions other_q ON other_q.id = other_exam_question.question_id
    JOIN question_banks other_qb ON other_qb.id = other_q.bank_id
    WHERE other_qb.exam_id <> ?
  )`;
}

function highFrequencyExistsSql(): string {
  return `EXISTS (
    SELECT 1
    FROM question_tag_map high_frequency_qtm
    JOIN question_tags high_frequency_qt ON high_frequency_qt.id = high_frequency_qtm.tag_id
    WHERE high_frequency_qtm.question_id = q.id AND high_frequency_qt.name = '${HIGH_FREQUENCY_TAG}'
  )`;
}

function cramPackWhereSql(): string {
  return `(
    COALESCE(uqs.is_important, 0) = 1
    OR COALESCE(uqs.wrong_count, 0) > 0
    OR uqs.mastery IN ('不会', '模糊')
    OR ${highFrequencyExistsSql()}
    OR (uqs.next_review_at IS NOT NULL AND uqs.next_review_at <= NOW())
  )`;
}

function countUnresolvedWrongAnswers(answerRows: AnswerHistoryRow[]): number {
  let unresolvedWrongCount = 0;
  for (let index = answerRows.length - 1; index >= 0; index -= 1) {
    const answerRow = answerRows[index];
    if (!answerRow) {
      continue;
    }
    if (answerRow.isCorrect) {
      break;
    }
    unresolvedWrongCount += 1;
  }
  return unresolvedWrongCount;
}

function escapeSqlLike(value: string): string {
  return value.replace(/[\\%_]/gu, (character) => `\\${character}`);
}

function limitSqlNumber(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_SEARCH_LIMIT;
  }
  return Math.max(0, Math.min(PRACTICE_LIMITS.MAX_ALLOWED, Math.trunc(value)));
}

function shuffleNumbers(values: number[]): number[] {
  const shuffledValues = [...values];
  for (let index = shuffledValues.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    const currentValue = shuffledValues[index];
    const swapValue = shuffledValues[swapIndex];
    if (currentValue === undefined || swapValue === undefined) {
      continue;
    }
    shuffledValues[index] = swapValue;
    shuffledValues[swapIndex] = currentValue;
  }
  return shuffledValues;
}

function getUserCacheKey(namespace: string, userId: number, questionBankExamId: number): string {
  return `${namespace}:${userId}:${questionBankExamId}`;
}

function parseJsonNumberArray(value: unknown): number[] {
  if (typeof value !== 'string') {
    return [];
  }
  const parsedValue = safeJsonParse(value) as unknown;
  if (!Array.isArray(parsedValue)) {
    return [];
  }
  return parsedValue.map((item) => Number(item)).filter((item) => Number.isFinite(item));
}

function parseJsonStringArray(value: unknown): string[] {
  if (typeof value !== 'string') {
    return [];
  }
  const parsedValue = safeJsonParse(value) as unknown;
  if (!Array.isArray(parsedValue)) {
    return [];
  }
  return parsedValue.map((item) => String(item)).filter((item) => item.length > 0);
}

function parseJsonNumberMap(value: unknown): Record<string, number> {
  if (typeof value !== 'string') {
    return {};
  }
  const parsedValue = safeJsonParse(value) as unknown;
  if (!parsedValue || typeof parsedValue !== 'object' || Array.isArray(parsedValue)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(parsedValue)
      .map(([key, item]) => [key, Number(item)] as const)
      .filter(([key, item]) => key && Number.isFinite(item) && item > 0)
  );
}

function createDefaultState(questionId: number): QuestionState {
  return {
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
}

function toRate(correctCount: number, totalCount: number): number {
  if (totalCount === 0) {
    return 0;
  }
  return Math.round((correctCount / totalCount) * 100);
}

function parseMasteryState(value: unknown): MasteryState | null {
  if (value === '掌握' || value === '模糊' || value === '不会') {
    return value;
  }
  return null;
}

function createDefaultExamRanking(): Pick<ExamReport, 'rank' | 'totalAttempts' | 'percentile'> {
  return {
    rank: 1,
    totalAttempts: 1,
    percentile: 100,
  };
}

function calculateExamTrendRanking(
  currentExamRow: DbRow,
  examRows: DbRow[]
): Pick<StudyStats['examTrend'][number], 'rank' | 'percentile'> {
  const totalAttempts = examRows.length;
  if (totalAttempts === 0) {
    return {
      rank: 0,
      percentile: 0,
    };
  }

  const currentScore = Number(currentExamRow.score ?? 0);
  const currentElapsedSeconds = Number(currentExamRow.elapsed_seconds ?? 0);
  const betterAttempts = examRows.filter((examRow) => {
    const score = Number(examRow.score ?? 0);
    const elapsedSeconds = Number(examRow.elapsed_seconds ?? 0);
    return score > currentScore || (score === currentScore && elapsedSeconds > 0 && elapsedSeconds < currentElapsedSeconds);
  }).length;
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

function calculateDaysSinceDate(value: unknown): number {
  const startDate = new Date(formatDateKey(value));
  const today = new Date(createRelativeDateKey(0));
  return Math.max(0, Math.floor((today.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000)));
}

function formatDateKey(value: unknown): string {
  if (typeof value === 'string') {
    return value.slice(0, 10);
  }
  const date = value instanceof Date ? value : new Date(String(value));
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateToIso(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString();
  }
  return new Date(String(value)).toISOString();
}

function isStudyQuestion(question: StudyQuestion | undefined): question is StudyQuestion {
  return question !== undefined;
}

function addUpdateField(fields: string[], values: unknown[], fieldName: string, value: unknown): void {
  if (value === undefined) {
    return;
  }
  fields.push(`${fieldName} = ?`);
  values.push(value);
}

function getOptionImages(images: QuestionImage[], optionKey: string): QuestionImage[] {
  return images.filter((image) => image.field === `option:${optionKey.trim().toUpperCase()}`);
}

function mapInteraction(row: DbRow): QuestionInteraction {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    questionId: Number(row.question_id),
    content: String(row.content),
    createdAt: dateToIso(row.created_at)
  };
}

function mapWrongReasonRecord(row: DbRow): WrongReasonRecord {
  return {
    id: Number(row.id),
    questionId: Number(row.question_id),
    attemptId: row.answer_record_id === null || row.answer_record_id === undefined ? null : Number(row.answer_record_id),
    reasonType: String(row.reason_type) as WrongReasonType,
    reasonSource: String(row.reason_source) as WrongReasonRecord['reasonSource'],
    createdAt: dateToIso(row.created_at),
  };
}

function createWrongBookStudyQuestion(row: DbRow, tags: string[], state: QuestionState): StudyQuestion {
  return {
    id: Number(row.question_id),
    questionBankExamId: Number(row.bank_exam_id ?? 0),
    questionNumber: Number(row.question_number),
    type: String(row.type) as Question['type'],
    question: String(row.question_text),
    questionHtml: String(row.question_html ?? row.question_text),
    options: [],
    referenceAnswer: '',
    answerText: '',
    answerHtml: '',
    explanation: '',
    explanationHtml: '',
    answerConstraint: null,
    images: [],
    chapter: String(row.chapter_name),
    knowledgePoint: String(row.knowledge_point_name),
    difficulty: String(row.difficulty ?? ''),
    source: String(row.source_type ?? '章节题'),
    tags,
    state,
  };
}

function calculateStreakDaysFromDateKeys(answeredDateKeys: string[]): number {
  const answeredDaySet = new Set(answeredDateKeys);
  let streakDays = 0;
  const cursor = new Date();
  while (answeredDaySet.has(formatDateKey(cursor))) {
    streakDays += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streakDays;
}

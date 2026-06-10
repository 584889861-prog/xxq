import bcrypt from 'bcryptjs';
import mysql, { type Pool, type ResultSetHeader } from 'mysql2/promise';
import { normalizeQuestionImagesForStorage } from '../core/question-bank.js';
import { judgeAnswer, normalizeReferenceAnswer } from '../core/scoring.js';
import type { Question, QuestionImage, QuestionOption } from '../core/types.js';
import { PRACTICE_LIMITS, STUDY_PLAN_CONSTANTS } from '../constants.js';
import { safeJsonParse } from '../utils/security-utils.js';
import type {
  AnswerRecordResult,
  AppUser,
  CreatePracticeInput,
  ExamAnswerInput,
  ExamReport,
  ExamSession,
  MasteryState,
  PracticeSession,
  QuestionInteraction,
  QuestionInteractions,
  QuestionState,
  SearchQuestionsInput,
  StudyQuestion,
  StudyPlan,
  StudyRepository,
  StudyStats,
  TodayStudyTask,
  UpdateQuestionInput
} from './repository.js';
import {
  calculateReviewLevelAfterCorrectAnswer,
  calculateReviewLevelAfterCorrectStreak,
  nextReviewDateForLevel,
  REVIEW_LEVEL_LIMITS,
  REVIEW_SCHEDULE_INTERVAL_DAYS,
} from './review-schedule.js';

interface MySqlRepositoryConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

type DbRow = Record<string, unknown>;

const DEFAULT_LIMIT = 20;
const MASTERED_CORRECT_STREAK = 3;
const IMPORTANT_WRONG_THRESHOLD = 2;

export function createMySqlRepository(config: MySqlRepositoryConfig): StudyRepository {
  const pool = mysql.createPool({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    charset: 'utf8mb4',
    waitForConnections: true,
    connectionLimit: 10,
    namedPlaceholders: false,
    multipleStatements: false // 显式禁用,防止SQL注入风险
  });

  return new MySqlRepository(pool);
}

class MySqlRepository implements StudyRepository {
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

  async getCategories(userId: number) {
    const questions = await this.getAllQuestionsForUser(userId);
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

  async searchQuestions(input: SearchQuestionsInput): Promise<StudyQuestion[]> {
    const questions = await this.getAllQuestionsForUser(input.userId);
    return this.applyQuestionFilters(questions, input).slice(0, input.limit ?? 100);
  }

  async getQuestion(userId: number, questionId: number): Promise<StudyQuestion | null> {
    const questionMap = await this.getQuestionsByIdsForUser(userId, [questionId]);
    return questionMap.get(questionId) ?? null;
  }

  async updateQuestion(input: UpdateQuestionInput): Promise<StudyQuestion> {
    const existingQuestionRows = await queryRows(this.pool, 'SELECT id FROM questions WHERE id = ? LIMIT 1', [input.questionId]);
    if (!existingQuestionRows[0]) {
      throw new Error(`Question ${input.questionId} not found`);
    }

    let chapterId: number | null = null;
    let knowledgePointId: number | null = null;
    if (input.chapter || input.knowledgePoint) {
      const currentRows = await queryRows(
        this.pool,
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
      chapterId = await this.ensureChapter(chapterName);
      knowledgePointId = await this.ensureKnowledgePoint(chapterId, knowledgePointName);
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
      await this.pool.query(
        `UPDATE questions SET ${updateFields.join(', ')} WHERE id = ?`,
        [...updateValues, input.questionId]
      );
    }

    if (input.options) {
      await this.pool.execute('DELETE FROM question_options WHERE question_id = ?', [input.questionId]);
      for (const [optionIndex, option] of input.options.entries()) {
        await this.pool.execute(
          `INSERT INTO question_options (question_id, option_key, option_text, option_html, is_reference, sort_order)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [input.questionId, option.key.trim().toUpperCase(), option.text.trim(), option.html ?? option.text, option.isReference ? 1 : 0, optionIndex]
        );
      }
    }

    if (input.images) {
      const normalizedImages = normalizeQuestionImagesForStorage(input.images);
      await this.pool.execute('DELETE FROM question_images WHERE question_id = ?', [input.questionId]);
      for (const image of normalizedImages) {
        await this.pool.execute(
          `INSERT INTO question_images (question_id, field_name, url, relative_path, local_path, public_path)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [input.questionId, image.field, image.url, image.relativePath, image.localPath, image.publicPath]
        );
      }
    }

    if (input.tags) {
      await this.pool.execute('DELETE FROM question_tag_map WHERE question_id = ?', [input.questionId]);
      await this.replaceQuestionTags(input.questionId, input.tags);
    }

    const updatedQuestion = await this.getQuestion(1, input.questionId);
    if (!updatedQuestion) {
      throw new Error(`Question ${input.questionId} not found after update`);
    }
    return updatedQuestion;
  }

  async createPracticeSession(input: CreatePracticeInput): Promise<PracticeSession> {
    let questions = await this.getAllQuestionsForUser(input.userId);

    if (input.mode === 'chapter' && input.chapter) {
      questions = questions.filter((question) => question.chapter === input.chapter);
    }
    questions = this.applyQuestionFilters(questions, input);
    if (input.mode === 'wrong') {
      questions = questions.filter((question) => question.state.wrongCount > 0);
    }
    if (input.mode === 'favorite') {
      questions = questions.filter((question) => question.state.isFavorite);
    }
    if (input.mode === 'knowledge' && input.knowledgePoint) {
      questions = questions.filter((question) => question.knowledgePoint === input.knowledgePoint);
    }
    if (input.mode === 'unattempted') {
      questions = questions.filter((question) => question.state.answeredCount === 0);
    }
    if (input.mode === 'highFrequency') {
      questions = questions.filter((question) => question.tags.includes('高频'));
    }
    if (input.mode === 'highFrequencyWrong') {
      questions = questions.filter((question) => question.tags.includes('高频') && question.state.wrongCount > 0);
    }
    if (input.mode === 'reviewDue') {
      questions = questions.filter((question) => isReviewDue(question.state));
    }
    if (input.mode === 'cramPack') {
      questions = questions
        .filter(isCramPackQuestion)
        .sort(compareCramPackPriority);
    }
    if (input.mode === 'repeat') {
      questions = questions.filter((question) => question.state.mastery !== '掌握');
    }
    if (input.type) {
      questions = questions.filter((question) => question.type === input.type);
    }
    if (input.difficulty) {
      questions = questions.filter((question) => question.difficulty === input.difficulty);
    }
    if (input.skipMastered) {
      questions = questions.filter((question) => question.state.mastery !== '掌握');
    }
    if (input.mode === 'random' || input.mode === 'highFrequency' || input.mode === 'highFrequencyWrong' || input.mode === 'reviewDue') {
      questions = shuffleItems(questions);
    }

    const defaultLimit = input.mode === 'cramPack' ? PRACTICE_LIMITS.CRAM_PACK_MAX : questions.length;
    const limit = input.limit ?? (input.mode === 'sequential' ? DEFAULT_LIMIT : defaultLimit);
    const questionIds = questions.slice(0, limit).map((question) => question.id);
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

  async getPracticeSession(userId: number, sessionId: number): Promise<PracticeSession | null> {
    const rows = await queryRows(
      this.pool,
      'SELECT id, mode, question_ids, created_at FROM practice_sessions WHERE id = ? AND user_id = ? LIMIT 1',
      [sessionId, userId]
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

  async getPracticeQuestions(userId: number, sessionId: number): Promise<StudyQuestion[]> {
    const session = await this.getPracticeSession(userId, sessionId);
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
  }): Promise<AnswerRecordResult> {
    const session = await this.getPracticeSession(input.userId, input.sessionId);
    if (!session || !session.questionIds.includes(input.questionId)) {
      throw new Error('Question is not part of this practice session');
    }

    return this.recordAnswer({
      userId: input.userId,
      questionId: input.questionId,
      answers: input.answers,
      elapsedSeconds: input.elapsedSeconds,
      source: 'practice',
      sessionId: input.sessionId
    });
  }

  async updateQuestionState(input: {
    userId: number;
    questionId: number;
    isFavorite?: boolean;
    isImportant?: boolean;
    mastery?: MasteryState | null;
    reviewLevel?: number;
    nextReviewAt?: string | null;
  }): Promise<QuestionState> {
    await this.ensureQuestionState(input.userId, input.questionId);

    if (typeof input.isFavorite === 'boolean') {
      await this.pool.execute(
        'UPDATE user_question_state SET is_favorite = ? WHERE user_id = ? AND question_id = ?',
        [input.isFavorite ? 1 : 0, input.userId, input.questionId]
      );
    }
    if (typeof input.isImportant === 'boolean') {
      await this.pool.execute(
        'UPDATE user_question_state SET is_important = ? WHERE user_id = ? AND question_id = ?',
        [input.isImportant ? 1 : 0, input.userId, input.questionId]
      );
    }
    if (input.mastery !== undefined) {
      const reviewLevelSqlExpression = reviewLevelSqlExpressionForMastery(input.mastery);
      const nextReviewAtSqlExpression = nextReviewAtSqlExpressionForMastery(input.mastery);
      await this.pool.execute(
        `UPDATE user_question_state
         SET mastery = ?, review_level = ${reviewLevelSqlExpression}, next_review_at = ${nextReviewAtSqlExpression}
         WHERE user_id = ? AND question_id = ?`,
        [input.mastery, input.userId, input.questionId]
      );
    }
    if (input.reviewLevel !== undefined) {
      await this.pool.execute(
        'UPDATE user_question_state SET review_level = ? WHERE user_id = ? AND question_id = ?',
        [input.reviewLevel, input.userId, input.questionId]
      );
    }
    if (input.nextReviewAt !== undefined) {
      await this.pool.execute(
        'UPDATE user_question_state SET next_review_at = ? WHERE user_id = ? AND question_id = ?',
        [input.nextReviewAt ? new Date(input.nextReviewAt) : null, input.userId, input.questionId]
      );
    }

    return this.getQuestionState(input.userId, input.questionId);
  }

  async createExam(input: { userId: number; questionCount: number; durationMinutes: number }): Promise<ExamSession> {
    const questionIds = shuffleItems(await this.getAllQuestionsForUser(input.userId))
      .slice(0, input.questionCount)
      .map((question) => question.id);

    const [result] = await this.pool.execute<ResultSetHeader>(
      'INSERT INTO exam_sessions (user_id, question_ids, duration_minutes, total_questions) VALUES (?, ?, ?, ?)',
      [input.userId, JSON.stringify(questionIds), input.durationMinutes, questionIds.length]
    );

    return {
      id: Number(result.insertId),
      questionIds,
      durationMinutes: input.durationMinutes,
      startedAt: new Date().toISOString(),
      submittedAt: null
    };
  }

  async getExamQuestions(userId: number, examId: number): Promise<StudyQuestion[]> {
    const rows = await queryRows(
      this.pool,
      'SELECT question_ids FROM exam_sessions WHERE id = ? AND user_id = ? LIMIT 1',
      [examId, userId]
    );
    const examRow = rows[0];
    if (!examRow) {
      return [];
    }

    const questionIds = parseJsonNumberArray(examRow.question_ids);
    const questionMap = await this.getQuestionsByIdsForUser(userId, questionIds);
    return questionIds.map((questionId) => questionMap.get(questionId)).filter(isStudyQuestion);
  }

  async submitExam(input: { userId: number; examId: number; answers: ExamAnswerInput[] }): Promise<ExamReport> {
    const rows = await queryRows(
      this.pool,
      'SELECT id, question_ids, submitted_at FROM exam_sessions WHERE id = ? AND user_id = ? LIMIT 1',
      [input.examId, input.userId]
    );
    const examRow = rows[0];
    if (!examRow) {
      throw new Error('Exam not found');
    }
    if (examRow.submitted_at) {
      const duplicateSubmitError = new Error('Exam already submitted');
      duplicateSubmitError.name = 'ConflictError';
      throw duplicateSubmitError;
    }

    const questionIds = parseJsonNumberArray(examRow.question_ids);
    let correctCount = 0;
    let elapsedSeconds = 0;
    const wrongQuestionIds: number[] = [];

    for (const questionId of questionIds) {
      const answer = input.answers.find((item) => item.questionId === questionId);
      const answerResult = await this.recordAnswer({
        userId: input.userId,
        questionId,
        answers: answer?.answers ?? [],
        elapsedSeconds: answer?.elapsedSeconds ?? 0,
        source: 'exam',
        sessionId: null
      });
      elapsedSeconds += answer?.elapsedSeconds ?? 0;
      if (answerResult.result.isCorrect) {
        correctCount += 1;
      } else {
        wrongQuestionIds.push(questionId);
      }

      await this.pool.execute(
        'INSERT INTO exam_answers (exam_id, question_id, submitted_answer, is_correct, elapsed_seconds) VALUES (?, ?, ?, ?, ?)',
        [input.examId, questionId, JSON.stringify(answerResult.result.submittedValues), answerResult.result.isCorrect ? 1 : 0, answer?.elapsedSeconds ?? 0]
      );
    }

    const report: ExamReport = {
      examId: input.examId,
      totalQuestions: questionIds.length,
      correctCount,
      score: toRate(correctCount, questionIds.length),
      elapsedSeconds,
      wrongQuestionIds,
    };

    await this.pool.execute(
      'UPDATE exam_sessions SET submitted_at = NOW(), score = ?, correct_count = ?, elapsed_seconds = ?, wrong_question_ids = ? WHERE id = ? AND user_id = ?',
      [report.score, report.correctCount, report.elapsedSeconds, JSON.stringify(wrongQuestionIds), input.examId, input.userId]
    );

    return report;
  }

  async getStats(userId: number): Promise<StudyStats> {
    const answerRows = await queryRows(
      this.pool,
      'SELECT question_id, is_correct, elapsed_seconds, answered_at FROM answer_records WHERE user_id = ? ORDER BY answered_at ASC',
      [userId]
    );
    const totalAnswered = answerRows.length;
    const correctCount = answerRows.filter((row) => Boolean(row.is_correct)).length;
    const todayKey = new Date().toISOString().slice(0, 10);
    const todayAnswered = answerRows.filter((row) => dateToIso(row.answered_at).slice(0, 10) === todayKey).length;
    const elapsedTotal = answerRows.reduce((total, row) => total + Number(row.elapsed_seconds), 0);
    const stateRows = await queryRows(this.pool, 'SELECT is_favorite, wrong_count, correct_count FROM user_question_state WHERE user_id = ?', [userId]);
    const wrongCount = stateRows.filter((row) => Number(row.wrong_count) > 0 && Number(row.correct_count) === 0).length;
    const favoriteCount = stateRows.filter((row) => Boolean(row.is_favorite)).length;
    const highFrequencyWrongRows = await queryRows(
      this.pool,
      `SELECT COUNT(DISTINCT q.id) AS count_value
       FROM questions q
       JOIN question_tag_map qtm ON qtm.question_id = q.id
       JOIN question_tags qt ON qt.id = qtm.tag_id
       JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?
       WHERE qt.name = '高频' AND uqs.wrong_count > 0`,
      [userId]
    );
    const questionCountRows = await queryRows(this.pool, 'SELECT COUNT(*) AS count_value FROM questions');
    const questionCount = Number(questionCountRows[0]?.count_value ?? 0);
    const answeredQuestionCount = new Set(answerRows.map((row) => Number(row.question_id))).size;

    return {
      totalAnswered,
      correctRate: toRate(correctCount, totalAnswered),
      wrongCount,
      favoriteCount,
      todayAnswered,
      averageElapsedSeconds: totalAnswered === 0 ? 0 : Math.round(elapsedTotal / totalAnswered),
      chapterAccuracy: await this.buildChapterAccuracy(userId),
      weakKnowledgePoints: await this.buildWeakKnowledgePoints(userId),
      examTrend: await this.buildExamTrend(userId),
      highFrequencyWrongCount: Number(highFrequencyWrongRows[0]?.count_value ?? 0),
      streakDays: calculateStreakDays(answerRows.map((row) => new Date(dateToIso(row.answered_at)))),
      progressPercent: toRate(answeredQuestionCount, questionCount)
    };
  }

  async upsertStudyPlan(userId: number, input: { examDate: string; dailyGoal: number; targetScore?: number; reminderTime?: string | null }): Promise<StudyPlan> {
    await this.pool.execute(
      `INSERT INTO study_plans (user_id, exam_date, daily_goal, target_score, reminder_time)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE exam_date = VALUES(exam_date), daily_goal = VALUES(daily_goal), target_score = VALUES(target_score), reminder_time = VALUES(reminder_time)`,
      [userId, input.examDate, input.dailyGoal, input.targetScore ?? STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE, input.reminderTime ?? null]
    );
    const plan = await this.getStudyPlan(userId);
    if (!plan) {
      throw new Error('Study plan was not saved');
    }
    return plan;
  }

  async getStudyPlan(userId: number): Promise<StudyPlan | null> {
    const rows = await queryRows(
      this.pool,
      'SELECT exam_date, daily_goal, target_score, reminder_time, updated_at FROM study_plans WHERE user_id = ? LIMIT 1',
      [userId]
    );
    const row = rows[0];
    if (!row) {
      return null;
    }
    return {
      examDate: dateToIso(row.exam_date).slice(0, 10),
      dailyGoal: Number(row.daily_goal),
      targetScore: Number(row.target_score ?? STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE),
      reminderTime: row.reminder_time ? String(row.reminder_time) : null,
      updatedAt: dateToIso(row.updated_at)
    };
  }

  async getTodayStudyTask(userId: number): Promise<TodayStudyTask> {
    const plan = await this.getStudyPlan(userId) ?? {
      examDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      dailyGoal: 60,
      targetScore: STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE,
      reminderTime: null,
      updatedAt: new Date().toISOString()
    };
    const rows = await queryRows(
      this.pool,
      `SELECT
         SUM(CASE WHEN uqs.answered_count IS NULL OR uqs.answered_count = 0 THEN 1 ELSE 0 END) AS unattempted_count,
         SUM(CASE WHEN uqs.next_review_at IS NOT NULL AND uqs.next_review_at <= NOW() THEN 1 ELSE 0 END) AS due_count
       FROM questions q
       LEFT JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?`,
      [userId]
    );
    const row = rows[0] ?? {};
    const remainingDays = Math.max(1, Math.ceil((Date.parse(plan.examDate) - Date.now()) / (24 * 60 * 60 * 1000)));
    const todayDueCount = Number(row.due_count ?? 0);
    const cramPackCountRows = await queryRows(
      this.pool,
      `SELECT COUNT(*) AS count_value
       FROM questions q
       LEFT JOIN user_question_state uqs ON uqs.question_id = q.id AND uqs.user_id = ?
       LEFT JOIN question_tag_map qtm ON qtm.question_id = q.id
       LEFT JOIN question_tags qt ON qt.id = qtm.tag_id AND qt.name = '高频'
       WHERE COALESCE(uqs.is_important, 0) = 1
          OR COALESCE(uqs.wrong_count, 0) > 0
          OR uqs.mastery IN ('不会', '模糊')
          OR qt.id IS NOT NULL
          OR (uqs.next_review_at IS NOT NULL AND uqs.next_review_at <= NOW())`,
      [userId]
    );
    return {
      dailyQuestionGoal: plan.dailyGoal,
      remainingDays,
      todayDueCount,
      unattemptedCount: Number(row.unattempted_count ?? 0),
      phases: ['第一轮完成未做题', '第二轮复刷错题和模糊题', '最后阶段模拟考试和高频题'],
      summary: `距离考试 ${remainingDays} 天，目标 ${plan.targetScore} 分，今日建议刷 ${plan.dailyGoal} 题，待复习 ${todayDueCount} 题，必背包 ${Number(cramPackCountRows[0]?.count_value ?? 0)} 题。`
    };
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
      throw new Error(`Question ${input.questionId} not found`);
    }

    const result = judgeAnswer(question.type, normalizeReferenceAnswer(question.referenceAnswer, question.type), input.answers);
    await this.ensureQuestionState(input.userId, input.questionId);
    await this.pool.execute(
      `UPDATE user_question_state
       SET answered_count = answered_count + 1,
           correct_count = correct_count + ?,
           wrong_count = wrong_count + ?,
           last_answered_at = NOW()
       WHERE user_id = ? AND question_id = ?`,
      [result.isCorrect ? 1 : 0, result.isCorrect ? 0 : 1, input.userId, input.questionId]
    );
    await this.pool.execute(
      `INSERT INTO answer_records (user_id, question_id, session_id, source, submitted_answer, is_correct, elapsed_seconds)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [input.userId, input.questionId, input.sessionId, input.source, JSON.stringify(result.submittedValues), result.isCorrect ? 1 : 0, input.elapsedSeconds]
    );
    await this.updateLearningStateFromAnswer(input.userId, input.questionId);

    const state = await this.getQuestionState(input.userId, input.questionId);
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

  private async updateLearningStateFromAnswer(userId: number, questionId: number): Promise<void> {
    const recentRows = await queryRows(
      this.pool,
      `SELECT is_correct
       FROM answer_records
       WHERE user_id = ? AND question_id = ?
       ORDER BY answered_at DESC, id DESC
       LIMIT ?`,
      [userId, questionId, MASTERED_CORRECT_STREAK]
    );
    const currentState = await this.getQuestionState(userId, questionId);
    const latestAnswerIsCorrect = Boolean(recentRows[0]?.is_correct);
    const correctStreak = recentRows.length === MASTERED_CORRECT_STREAK
      && recentRows.every((row) => Boolean(row.is_correct));

    let nextMastery = currentState.mastery;
    let nextReviewLevel = currentState.reviewLevel;
    let nextReviewAt = currentState.nextReviewAt;
    let nextIsImportant = currentState.isImportant;

    if (correctStreak) {
      nextMastery = '掌握';
      nextReviewLevel = calculateReviewLevelAfterCorrectStreak(currentState.reviewLevel);
      nextReviewAt = nextReviewDateForLevel(nextReviewLevel);
    } else if (!latestAnswerIsCorrect) {
      nextMastery = currentState.wrongCount >= IMPORTANT_WRONG_THRESHOLD ? '不会' : '模糊';
      nextReviewLevel = 0;
      nextReviewAt = nextReviewDateForLevel(nextReviewLevel);
      nextIsImportant = currentState.isImportant || currentState.wrongCount >= IMPORTANT_WRONG_THRESHOLD;
    } else {
      nextMastery = currentState.mastery ?? '模糊';
      nextReviewLevel = calculateReviewLevelAfterCorrectAnswer(currentState.reviewLevel);
      nextReviewAt = nextReviewDateForLevel(nextReviewLevel);
    }

    await this.pool.execute(
      `UPDATE user_question_state
       SET mastery = ?, review_level = ?, next_review_at = ?, is_important = ?
       WHERE user_id = ? AND question_id = ?`,
      [nextMastery, nextReviewLevel, nextReviewAt ? new Date(nextReviewAt) : null, nextIsImportant ? 1 : 0, userId, questionId]
    );
  }

  private async getAllQuestionsForUser(userId: number): Promise<StudyQuestion[]> {
    const rows = await queryRows(
      this.pool,
      `SELECT q.*, c.name AS chapter_name, kp.name AS knowledge_point_name
       FROM questions q
       JOIN chapters c ON c.id = q.chapter_id
       JOIN knowledge_points kp ON kp.id = q.knowledge_point_id
       ORDER BY q.question_number ASC`
    );
    return this.hydrateQuestions(userId, rows);
  }

  private async getQuestionsByIdsForUser(userId: number, questionIds: number[]): Promise<Map<number, StudyQuestion>> {
    if (questionIds.length === 0) {
      return new Map();
    }
    const placeholders = questionIds.map(() => '?').join(',');
    const rows = await queryRows(
      this.pool,
      `SELECT q.*, c.name AS chapter_name, kp.name AS knowledge_point_name
       FROM questions q
       JOIN chapters c ON c.id = q.chapter_id
       JOIN knowledge_points kp ON kp.id = q.knowledge_point_id
       WHERE q.id IN (${placeholders})`,
      questionIds
    );
    const hydratedQuestions = await this.hydrateQuestions(userId, rows);
    return new Map(hydratedQuestions.map((question) => [question.id, question]));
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

  private async ensureQuestionState(userId: number, questionId: number): Promise<void> {
    await this.pool.execute(
      `INSERT IGNORE INTO user_question_state
       (user_id, question_id, is_favorite, is_important, mastery, review_level, next_review_at, wrong_count, correct_count, answered_count)
       VALUES (?, ?, 0, 0, NULL, 0, NULL, 0, 0, 0)`,
      [userId, questionId]
    );
  }

  private async getQuestionState(userId: number, questionId: number): Promise<QuestionState> {
    await this.ensureQuestionState(userId, questionId);
    const rows = await queryRows(
      this.pool,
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

  private async buildChapterAccuracy(userId: number): Promise<StudyStats['chapterAccuracy']> {
    const rows = await queryRows(
      this.pool,
      `SELECT c.name AS chapter, COUNT(*) AS answered, SUM(ar.is_correct) AS correct_count
       FROM answer_records ar
       JOIN questions q ON q.id = ar.question_id
       JOIN chapters c ON c.id = q.chapter_id
       WHERE ar.user_id = ?
       GROUP BY c.name
       ORDER BY answered DESC`,
      [userId]
    );

    return rows.map((row) => ({
      chapter: String(row.chapter),
      answered: Number(row.answered),
      correctRate: toRate(Number(row.correct_count ?? 0), Number(row.answered))
    }));
  }

  private async buildWeakKnowledgePoints(userId: number): Promise<StudyStats['weakKnowledgePoints']> {
    const rows = await queryRows(
      this.pool,
      `SELECT kp.name AS knowledge_point, COUNT(*) AS answered, SUM(CASE WHEN ar.is_correct = 0 THEN 1 ELSE 0 END) AS wrong_count
       FROM answer_records ar
       JOIN questions q ON q.id = ar.question_id
       JOIN knowledge_points kp ON kp.id = q.knowledge_point_id
       WHERE ar.user_id = ?
       GROUP BY kp.name
       HAVING wrong_count > 0
       ORDER BY wrong_count DESC, answered DESC
       LIMIT 8`,
      [userId]
    );

    return rows.map((row) => ({
      knowledgePoint: String(row.knowledge_point),
      wrongCount: Number(row.wrong_count),
      answered: Number(row.answered)
    }));
  }

  private async buildExamTrend(userId: number): Promise<StudyStats['examTrend']> {
    const rows = await queryRows(
      this.pool,
      `SELECT id, score, submitted_at
       FROM exam_sessions
       WHERE user_id = ? AND submitted_at IS NOT NULL
       ORDER BY submitted_at ASC`,
      [userId]
    );

    return rows.map((row) => ({
      examId: Number(row.id),
      score: Number(row.score),
      submittedAt: dateToIso(row.submitted_at)
    }));
  }

  private async ensureChapter(chapterName: string): Promise<number> {
    await this.pool.execute('INSERT IGNORE INTO chapters (name) VALUES (?)', [chapterName]);
    const rows = await queryRows(this.pool, 'SELECT id FROM chapters WHERE name = ? LIMIT 1', [chapterName]);
    return Number(rows[0]?.id);
  }

  private async ensureKnowledgePoint(chapterId: number, knowledgePointName: string): Promise<number> {
    await this.pool.execute('INSERT IGNORE INTO knowledge_points (chapter_id, name) VALUES (?, ?)', [chapterId, knowledgePointName]);
    const rows = await queryRows(
      this.pool,
      'SELECT id FROM knowledge_points WHERE chapter_id = ? AND name = ? LIMIT 1',
      [chapterId, knowledgePointName]
    );
    return Number(rows[0]?.id);
  }

  private async replaceQuestionTags(questionId: number, tags: string[]): Promise<void> {
    for (const tag of tags) {
      await this.pool.execute('INSERT IGNORE INTO question_tags (name) VALUES (?)', [tag]);
      const rows = await queryRows(this.pool, 'SELECT id FROM question_tags WHERE name = ? LIMIT 1', [tag]);
      const tagId = Number(rows[0]?.id);
      await this.pool.execute('INSERT IGNORE INTO question_tag_map (question_id, tag_id) VALUES (?, ?)', [questionId, tagId]);
    }
  }

  private applyQuestionFilters<T extends StudyQuestion>(questions: T[], input: SearchQuestionsInput | CreatePracticeInput): T[] {
    let filteredQuestions = questions;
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
      if (input.scope === 'cramPack') {
        filteredQuestions = filteredQuestions.filter(isCramPackQuestion).sort(compareCramPackPriority);
      }
    }
    return filteredQuestions;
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
}

async function queryRows(pool: Pool, sql: string, params: unknown[] = []): Promise<DbRow[]> {
  const [rows] = await pool.query(sql, params);
  return rows as DbRow[];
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

function shuffleItems<T>(items: T[]): T[] {
  return [...items].sort(() => Math.random() - 0.5);
}

function toRate(correctCount: number, totalCount: number): number {
  if (totalCount === 0) {
    return 0;
  }
  return Math.round((correctCount / totalCount) * 100);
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

function isReviewDue(state: QuestionState): boolean {
  return Boolean(state.nextReviewAt && Date.parse(state.nextReviewAt) <= Date.now());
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

function calculateStreakDays(answeredDates: Date[]): number {
  const answeredDaySet = new Set(answeredDates.map((date) => date.toISOString().slice(0, 10)));
  let streakDays = 0;
  const cursor = new Date();
  while (answeredDaySet.has(cursor.toISOString().slice(0, 10))) {
    streakDays += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streakDays;
}

function reviewLevelSqlExpressionForMastery(mastery: MasteryState | null): string {
  if (!mastery) {
    return '0';
  }

  if (mastery === '掌握') {
    return `GREATEST(review_level, ${REVIEW_LEVEL_LIMITS.MIN_STORED_LEVEL_BY_MASTERY.掌握})`;
  }

  if (mastery === '模糊') {
    return `GREATEST(review_level, ${REVIEW_LEVEL_LIMITS.MIN_STORED_LEVEL_BY_MASTERY.模糊})`;
  }

  return `${REVIEW_LEVEL_LIMITS.MIN_STORED_LEVEL_BY_MASTERY.不会}`;
}

function nextReviewAtSqlExpressionForMastery(mastery: MasteryState | null): string {
  if (!mastery) {
    return 'next_review_at';
  }

  return `DATE_ADD(NOW(), INTERVAL ${reviewIntervalDaysSqlExpression(reviewScheduleLevelSqlExpressionForMastery(mastery))} DAY)`;
}

function reviewScheduleLevelSqlExpressionForMastery(mastery: MasteryState): string {
  if (mastery === '掌握') {
    return `GREATEST(review_level, ${REVIEW_LEVEL_LIMITS.MIN_SCHEDULE_LEVEL_BY_MASTERY.掌握})`;
  }

  if (mastery === '模糊') {
    return `GREATEST(review_level, ${REVIEW_LEVEL_LIMITS.MIN_SCHEDULE_LEVEL_BY_MASTERY.模糊})`;
  }

  return `${REVIEW_LEVEL_LIMITS.MIN_SCHEDULE_LEVEL_BY_MASTERY.不会}`;
}

function reviewIntervalDaysSqlExpression(reviewLevelSqlExpression: string): string {
  const reviewLevelCaseBranches = REVIEW_SCHEDULE_INTERVAL_DAYS
    .map((intervalDays, reviewLevel) => `WHEN ${reviewLevel} THEN ${intervalDays}`)
    .join(' ');

  return `CASE LEAST(GREATEST(${reviewLevelSqlExpression}, 0), ${REVIEW_LEVEL_LIMITS.MAX_REVIEW_LEVEL}) ${reviewLevelCaseBranches} ELSE 1 END`;
}

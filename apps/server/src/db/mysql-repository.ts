import bcrypt from 'bcryptjs';
import mysql, { type Pool, type ResultSetHeader } from 'mysql2/promise';
import { judgeAnswer, normalizeReferenceAnswer } from '../core/scoring.js';
import type { Question, QuestionImage, QuestionOption } from '../core/types.js';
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
  StudyQuestion,
  StudyRepository,
  StudyStats
} from './repository.js';

interface MySqlRepositoryConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

type DbRow = Record<string, unknown>;

const DEFAULT_LIMIT = 20;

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
    namedPlaceholders: false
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

  async createPracticeSession(input: CreatePracticeInput): Promise<PracticeSession> {
    let questions = await this.getAllQuestionsForUser(input.userId);

    if (input.mode === 'chapter' && input.chapter) {
      questions = questions.filter((question) => question.chapter === input.chapter);
    }
    if (input.mode === 'wrong') {
      questions = questions.filter((question) => question.state.wrongCount > 0);
    }
    if (input.mode === 'favorite') {
      questions = questions.filter((question) => question.state.isFavorite);
    }
    if (input.type) {
      questions = questions.filter((question) => question.type === input.type);
    }
    if (input.difficulty) {
      questions = questions.filter((question) => question.difficulty === input.difficulty);
    }
    if (input.mode === 'random') {
      questions = shuffleItems(questions);
    }

    const limit = input.limit ?? (input.mode === 'sequential' ? DEFAULT_LIMIT : questions.length);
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
    mastery?: MasteryState | null;
  }): Promise<QuestionState> {
    await this.ensureQuestionState(input.userId, input.questionId);

    if (typeof input.isFavorite === 'boolean') {
      await this.pool.execute(
        'UPDATE user_question_state SET is_favorite = ? WHERE user_id = ? AND question_id = ?',
        [input.isFavorite ? 1 : 0, input.userId, input.questionId]
      );
    }
    if (input.mastery !== undefined) {
      await this.pool.execute(
        'UPDATE user_question_state SET mastery = ? WHERE user_id = ? AND question_id = ?',
        [input.mastery, input.userId, input.questionId]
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
      wrongQuestionIds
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

    return {
      totalAnswered,
      correctRate: toRate(correctCount, totalAnswered),
      wrongCount,
      favoriteCount,
      todayAnswered,
      averageElapsedSeconds: totalAnswered === 0 ? 0 : Math.round(elapsedTotal / totalAnswered),
      chapterAccuracy: await this.buildChapterAccuracy(userId),
      weakKnowledgePoints: await this.buildWeakKnowledgePoints(userId),
      examTrend: await this.buildExamTrend(userId)
    };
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

    const state = await this.getQuestionState(input.userId, input.questionId);
    const updatedQuestion = {
      ...question,
      state
    };

    return {
      result,
      question: updatedQuestion,
      state
    };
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
    const optionsByQuestion = await this.loadOptions(questionIds);
    const imagesByQuestion = await this.loadImages(questionIds);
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
        tags: tagsByQuestion.get(questionId) ?? [],
        state: statesByQuestion.get(questionId) ?? createDefaultState(questionId)
      };
    });
  }

  private async loadOptions(questionIds: number[]): Promise<Map<number, QuestionOption[]>> {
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
        isReference: Boolean(row.is_reference)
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
      `SELECT question_id, field_name, url, relative_path, public_path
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
      `SELECT question_id, is_favorite, mastery, wrong_count, correct_count, answered_count, last_answered_at
       FROM user_question_state
       WHERE user_id = ? AND question_id IN (${questionIds.map(() => '?').join(',')})`,
      [userId, ...questionIds]
    );
    for (const row of rows) {
      const questionId = Number(row.question_id);
      statesByQuestion.set(questionId, {
        questionId,
        isFavorite: Boolean(row.is_favorite),
        mastery: row.mastery ? String(row.mastery) as MasteryState : null,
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
       (user_id, question_id, is_favorite, mastery, wrong_count, correct_count, answered_count)
       VALUES (?, ?, 0, NULL, 0, 0, 0)`,
      [userId, questionId]
    );
  }

  private async getQuestionState(userId: number, questionId: number): Promise<QuestionState> {
    await this.ensureQuestionState(userId, questionId);
    const rows = await queryRows(
      this.pool,
      `SELECT question_id, is_favorite, mastery, wrong_count, correct_count, answered_count, last_answered_at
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
      mastery: row.mastery ? String(row.mastery) as MasteryState : null,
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
}

async function queryRows(pool: Pool, sql: string, params: unknown[] = []): Promise<DbRow[]> {
  const [rows] = await pool.query(sql, params);
  return rows as DbRow[];
}

function parseJsonNumberArray(value: unknown): number[] {
  if (typeof value !== 'string') {
    return [];
  }
  const parsedValue = JSON.parse(value) as unknown;
  if (!Array.isArray(parsedValue)) {
    return [];
  }
  return parsedValue.map((item) => Number(item)).filter((item) => Number.isFinite(item));
}

function createDefaultState(questionId: number): QuestionState {
  return {
    questionId,
    isFavorite: false,
    mastery: null,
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

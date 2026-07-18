/**
 * 题库导入脚本
 * 
 * 安全注意事项:
 * - 此脚本使用 multipleStatements: true 以支持批量执行SQL语句(DDL/DML)
 * - 该配置会增加SQL注入风险,仅用于受信任的本地数据导入场景
 * - 生产环境数据库连接必须显式设置 multipleStatements: false
 * - 参见: apps/server/src/db/mysql-repository.ts (生产环境已禁用)
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import mysql, { type Pool, type ResultSetHeader } from 'mysql2/promise';
import {
  assertAiTrainerCompiledArtifactsCurrent,
  type AiTrainerCompiledArtifactPaths,
  type VerifiedAiTrainerCompiledArtifacts,
} from '../core/ai-trainer-content-manifest.js';
import { buildHeuristicClassification, validateClassificationCoverage } from '../core/classification.js';
import { projectFileExists, readProjectTextFile, writeProjectTextFile } from '../core/project-files.js';
import { loadQuestionBankFromFile, loadQuestionBankFromText } from '../core/question-bank.js';
import type { Question, QuestionClassification } from '../core/types.js';
import type { AppConfig } from '../config.js';
import { safeJsonParse } from '../utils/security-utils.js';
import {
  AI_TRAINER_CLASSIFICATION_FILE,
  AI_TRAINER_COMPILED_ARTIFACT_PATHS,
  CLASSIFICATION_FILE,
  RAW_BANK_FILE,
  SCHEMA_FILE,
} from './paths.js';

type LoadedQuestionBank = ReturnType<typeof loadQuestionBankFromFile>;
type RuntimeConfigLoader = () => AppConfig | Promise<AppConfig>;
type AiQuestionBankParser = (
  rawBankText: string,
  classificationItems: readonly unknown[],
) => LoadedQuestionBank;

interface QuestionBankImport {
  bank: LoadedQuestionBank;
  classificationFile: URL;
  validateChapter: boolean;
  classification: QuestionClassification[];
}

export interface QuestionBankImportDependencies {
  artifactPaths?: AiTrainerCompiledArtifactPaths;
  assertArtifactsCurrent?: typeof assertAiTrainerCompiledArtifactsCurrent;
  afterGate?: (snapshot: VerifiedAiTrainerCompiledArtifacts) => void | Promise<void>;
  parseAiQuestionBank?: AiQuestionBankParser;
  loadRuntimeConfig?: RuntimeConfigLoader;
  createPool?: typeof mysql.createPool;
}

async function loadRuntimeConfigAfterGate(): Promise<AppConfig> {
  const { loadConfig } = await import('../config.js');
  return loadConfig();
}

function parseVerifiedAiQuestionBank(rawBankText: string): LoadedQuestionBank {
  return loadQuestionBankFromText(rawBankText);
}

function loadQuestionBankImports(
  verifiedSnapshot: VerifiedAiTrainerCompiledArtifacts,
  parseAiQuestionBank: AiQuestionBankParser,
): QuestionBankImport[] {
  const aiQuestionBank = parseAiQuestionBank(
    verifiedSnapshot.rawBank.text,
    verifiedSnapshot.classification.value,
  );
  const aiClassification = verifiedSnapshot.classification.value as unknown as QuestionClassification[];
  validateClassificationCoverage(aiQuestionBank.questions, aiClassification, {
    validateChapter: false,
  });

  const historicalQuestionBank = loadQuestionBankFromFile(RAW_BANK_FILE);
  const historicalClassification = loadOrGenerateClassification(
    historicalQuestionBank,
    CLASSIFICATION_FILE,
  );
  validateClassificationCoverage(historicalQuestionBank.questions, historicalClassification, {
    validateChapter: true,
  });
  return [
    {
      bank: historicalQuestionBank,
      classificationFile: CLASSIFICATION_FILE,
      validateChapter: true,
      classification: historicalClassification,
    },
    {
      bank: aiQuestionBank,
      classificationFile: AI_TRAINER_CLASSIFICATION_FILE,
      validateChapter: false,
      classification: aiClassification,
    },
  ];
}

export async function runQuestionBankImport({
  artifactPaths = AI_TRAINER_COMPILED_ARTIFACT_PATHS,
  assertArtifactsCurrent = assertAiTrainerCompiledArtifactsCurrent,
  afterGate,
  parseAiQuestionBank = parseVerifiedAiQuestionBank,
  loadRuntimeConfig = loadRuntimeConfigAfterGate,
  createPool = mysql.createPool,
}: QuestionBankImportDependencies = {}): Promise<void> {
  const verifiedSnapshot = assertArtifactsCurrent(artifactPaths);
  await afterGate?.(verifiedSnapshot);
  const questionBankImports = loadQuestionBankImports(verifiedSnapshot, parseAiQuestionBank);
  const config = await loadRuntimeConfig();
  // ⚠️ 此连接仅用于受信任的本地全量导入，生产请求链路禁止 multipleStatements。
  const pool = createPool({
    ...config.database,
    charset: 'utf8mb4',
    waitForConnections: true,
    connectionLimit: 5,
    multipleStatements: true,
  });
  console.warn('⚠️  导入脚本使用 multipleStatements=true,请勿在生产环境复用此配置');
  try {
    await applySchema(pool);
    await resetQuestionData(pool);
    const userId = await upsertAdminUser(pool, config.admin);
    for (const questionBankImport of questionBankImports) {
      const bankId = await insertQuestionBank(pool, questionBankImport.bank);
      await importQuestions(pool, bankId, questionBankImport.bank.questions, questionBankImport.classification);
    }
    await verifyImport(pool, userId, questionBankImports);
    const importedQuestionCount = questionBankImports.reduce(
      (totalCount, item) => totalCount + item.bank.questions.length,
      0,
    );
    console.log(`import finished: ${importedQuestionCount} questions, admin user id ${userId}`);
  } finally {
    await pool.end();
  }
}

function loadOrGenerateClassification(
  questionBank: ReturnType<typeof loadQuestionBankFromFile>,
  classificationFile: URL,
): QuestionClassification[] {
  if (projectFileExists(classificationFile)) {
    return safeJsonParse(readProjectTextFile(classificationFile)) as QuestionClassification[];
  }

  const generatedClassification = buildHeuristicClassification(questionBank.questions);
  writeProjectTextFile(classificationFile, `${JSON.stringify(generatedClassification, null, 2)}\n`);
  return generatedClassification;
}

async function applySchema(pool: Pool): Promise<void> {
  const schemaSql = readProjectTextFile(SCHEMA_FILE);
  await pool.query(schemaSql);
}

async function resetQuestionData(pool: Pool): Promise<void> {
  await pool.query(`
    SET FOREIGN_KEY_CHECKS = 0;
    TRUNCATE TABLE exam_answers;
    TRUNCATE TABLE exam_sessions;
    TRUNCATE TABLE answer_records;
    TRUNCATE TABLE practice_sessions;
    TRUNCATE TABLE user_question_state;
    TRUNCATE TABLE question_tag_map;
    TRUNCATE TABLE question_tags;
    TRUNCATE TABLE question_images;
    TRUNCATE TABLE question_options;
    TRUNCATE TABLE questions;
    TRUNCATE TABLE knowledge_points;
    TRUNCATE TABLE chapters;
    TRUNCATE TABLE question_banks;
    SET FOREIGN_KEY_CHECKS = 1;
  `);
}

async function upsertAdminUser(
  pool: Pool,
  adminConfig: AppConfig['admin'],
): Promise<number> {
  const passwordHash = await bcrypt.hash(adminConfig.password, 12);
  await pool.execute(
    `INSERT INTO users (username, password_hash)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)`,
    [adminConfig.username, passwordHash]
  );
  const [rows] = await pool.query('SELECT id FROM users WHERE username = ? LIMIT 1', [adminConfig.username]);
  const userRow = (rows as Array<{ id: number }>)[0];
  if (!userRow) {
    throw new Error('Admin user was not created');
  }
  return Number(userRow.id);
}

async function insertQuestionBank(pool: Pool, questionBank: ReturnType<typeof loadQuestionBankFromFile>): Promise<number> {
  const [result] = await pool.execute<ResultSetHeader>(
    'INSERT INTO question_banks (exam_id, title, source_url) VALUES (?, ?, ?)',
    [questionBank.examId, questionBank.title, questionBank.sourceUrl]
  );
  return Number(result.insertId);
}

async function importQuestions(
  pool: Pool,
  bankId: number,
  questions: Question[],
  classificationItems: QuestionClassification[],
): Promise<void> {
  const classificationByQuestionNumber = new Map(classificationItems.map((item) => [item.questionNumber, item]));

  for (const question of questions) {
    const classification = classificationByQuestionNumber.get(question.questionNumber);
    if (!classification) {
      throw new Error(`Missing classification for question ${question.questionNumber}`);
    }

    const chapterId = await ensureChapter(pool, classification.chapter);
    const knowledgePointId = await ensureKnowledgePoint(pool, chapterId, classification.knowledgePoint);
    const questionId = await insertQuestion(pool, bankId, chapterId, knowledgePointId, question, classification);
    await insertQuestionOptions(pool, questionId, question);
    await insertQuestionImages(pool, questionId, question);
    await insertQuestionTags(pool, questionId, classification.tags);
  }
}

async function ensureChapter(pool: Pool, chapterName: string): Promise<number> {
  await pool.execute('INSERT IGNORE INTO chapters (name) VALUES (?)', [chapterName]);
  const [rows] = await pool.query('SELECT id FROM chapters WHERE name = ? LIMIT 1', [chapterName]);
  return Number((rows as Array<{ id: number }>)[0]?.id);
}

async function ensureKnowledgePoint(pool: Pool, chapterId: number, knowledgePointName: string): Promise<number> {
  await pool.execute('INSERT IGNORE INTO knowledge_points (chapter_id, name) VALUES (?, ?)', [chapterId, knowledgePointName]);
  const [rows] = await pool.query(
    'SELECT id FROM knowledge_points WHERE chapter_id = ? AND name = ? LIMIT 1',
    [chapterId, knowledgePointName]
  );
  return Number((rows as Array<{ id: number }>)[0]?.id);
}

async function insertQuestion(
  pool: Pool,
  bankId: number,
  chapterId: number,
  knowledgePointId: number,
  question: Question,
  classification: QuestionClassification
): Promise<number> {
  const [result] = await pool.execute<ResultSetHeader>(
    `INSERT INTO questions
     (bank_id, question_number, type, question_text, question_html, reference_answer, answer_text,
      answer_html, explanation, explanation_html, answer_constraint, chapter_id, knowledge_point_id, difficulty, source_type)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      bankId,
      question.questionNumber,
      question.type,
      question.question,
      question.questionHtml,
      question.referenceAnswer,
      question.answerText,
      question.answerHtml,
      question.explanation,
      question.explanationHtml,
      question.answerConstraint,
      chapterId,
      knowledgePointId,
      classification.difficulty,
      '章节题'
    ]
  );
  return Number(result.insertId);
}

async function insertQuestionOptions(pool: Pool, questionId: number, question: Question): Promise<void> {
  for (const [optionIndex, option] of question.options.entries()) {
    await pool.execute(
      `INSERT INTO question_options
       (question_id, option_key, option_text, option_html, is_reference, sort_order)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [questionId, option.key, option.text, option.html, option.isReference ? 1 : 0, optionIndex]
    );
  }
}

async function insertQuestionImages(pool: Pool, questionId: number, question: Question): Promise<void> {
  for (const image of question.images) {
    await pool.execute(
      `INSERT INTO question_images (question_id, field_name, url, relative_path, local_path, public_path)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [questionId, image.field, image.url, image.relativePath, image.localPath, image.publicPath]
    );
  }
}

async function insertQuestionTags(pool: Pool, questionId: number, tags: string[]): Promise<void> {
  for (const tag of tags) {
    await pool.execute('INSERT IGNORE INTO question_tags (name) VALUES (?)', [tag]);
    const [rows] = await pool.query('SELECT id FROM question_tags WHERE name = ? LIMIT 1', [tag]);
    const tagId = Number((rows as Array<{ id: number }>)[0]?.id);
    await pool.execute('INSERT IGNORE INTO question_tag_map (question_id, tag_id) VALUES (?, ?)', [questionId, tagId]);
  }
}

async function verifyImport(
  pool: Pool,
  userId: number,
  questionBankImports: QuestionBankImport[],
): Promise<void> {
  const expectedQuestionCount = questionBankImports.reduce((totalCount, item) => totalCount + item.bank.questions.length, 0);
  const [questionRows] = await pool.query('SELECT COUNT(*) AS count_value FROM questions');
  const questionCount = Number((questionRows as Array<{ count_value: number }>)[0]?.count_value);
  if (questionCount !== expectedQuestionCount) {
    throw new Error(`Question import count mismatch: expected ${expectedQuestionCount}, received ${questionCount}`);
  }

  const [userRows] = await pool.query('SELECT COUNT(*) AS count_value FROM users WHERE id = ?', [userId]);
  const userCount = Number((userRows as Array<{ count_value: number }>)[0]?.count_value);
  if (userCount !== 1) {
    throw new Error('Admin user import verification failed');
  }

  const expectedImageCount = questionBankImports.reduce(
    (totalCount, item) => totalCount + item.bank.questions.reduce((bankImageCount, question) => bankImageCount + question.images.length, 0),
    0,
  );
  const [imageRows] = await pool.query('SELECT COUNT(*) AS count_value FROM question_images');
  const imageCount = Number((imageRows as Array<{ count_value: number }>)[0]?.count_value);
  if (imageCount !== expectedImageCount) {
    throw new Error(`Question image import count mismatch: expected ${expectedImageCount}, received ${imageCount}`);
  }
}

function isDirectExecution(): boolean {
  return typeof process.argv[1] === 'string'
    && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
}

if (isDirectExecution()) {
  try {
    await runQuestionBankImport();
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(`question bank import failed: ${errorMessage}`);
    process.exitCode = 1;
  }
}

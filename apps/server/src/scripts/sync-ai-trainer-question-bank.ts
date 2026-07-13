import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql, { type PoolConnection, type ResultSetHeader } from 'mysql2/promise';
import {
  assertAiTrainerCompiledArtifactsCurrent,
  type AiTrainerCompiledArtifactPaths,
  type VerifiedAiTrainerCompiledArtifacts,
} from '../core/ai-trainer-content-manifest.js';
import { validateClassificationCoverage } from '../core/classification.js';
import { loadQuestionBankFromText } from '../core/question-bank.js';
import type { Question, QuestionClassification } from '../core/types.js';
import type { AppConfig } from '../config.js';
import {
  AI_TRAINER_COMPILED_ARTIFACT_PATHS,
} from './paths.js';

const AI_TRAINER_SOURCE_TYPE = '章节题';
const DATABASE_CONNECTION_LIMIT = 2;

type LoadedQuestionBank = ReturnType<typeof loadQuestionBankFromText>;
type RuntimeConfigLoader = () => AppConfig | Promise<AppConfig>;
type AiQuestionBankParser = (
  rawBankText: string,
  classificationItems: readonly unknown[],
) => LoadedQuestionBank;

async function loadRuntimeConfigAfterGate(): Promise<AppConfig> {
  const { loadConfig } = await import('../config.js');
  return loadConfig();
}

function parseVerifiedAiQuestionBank(rawBankText: string): LoadedQuestionBank {
  return loadQuestionBankFromText(rawBankText);
}

export interface AiTrainerQuestionBankSyncDependencies {
  artifactPaths?: AiTrainerCompiledArtifactPaths;
  assertArtifactsCurrent?: typeof assertAiTrainerCompiledArtifactsCurrent;
  afterGate?: (snapshot: VerifiedAiTrainerCompiledArtifacts) => void | Promise<void>;
  parseAiQuestionBank?: AiQuestionBankParser;
  loadRuntimeConfig?: RuntimeConfigLoader;
  createPool?: typeof mysql.createPool;
}

export async function runAiTrainerQuestionBankSync({
  artifactPaths = AI_TRAINER_COMPILED_ARTIFACT_PATHS,
  assertArtifactsCurrent = assertAiTrainerCompiledArtifactsCurrent,
  afterGate,
  parseAiQuestionBank = parseVerifiedAiQuestionBank,
  loadRuntimeConfig = loadRuntimeConfigAfterGate,
  createPool = mysql.createPool,
}: AiTrainerQuestionBankSyncDependencies = {}): Promise<void> {
  const verifiedSnapshot = assertArtifactsCurrent(artifactPaths);
  await afterGate?.(verifiedSnapshot);
  const questionBank = parseAiQuestionBank(
    verifiedSnapshot.rawBank.text,
    verifiedSnapshot.classification.value,
  );
  const classificationItems = verifiedSnapshot.classification.value as unknown as QuestionClassification[];
  validateClassificationCoverage(questionBank.questions, classificationItems, {
    validateChapter: false,
  });
  const config = await loadRuntimeConfig();
  const pool = createPool({
    ...config.database,
    charset: 'utf8mb4',
    waitForConnections: true,
    connectionLimit: DATABASE_CONNECTION_LIMIT,
    multipleStatements: false,
  });
  let connection: PoolConnection | null = null;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const bankId = await upsertQuestionBank(connection, questionBank);
    await syncQuestions(connection, bankId, questionBank.questions, classificationItems);
    await verifyQuestionBank(connection, bankId, questionBank.questions.length);
    await connection.commit();
    console.log(`AI trainer question bank synced: ${questionBank.questions.length} questions`);
  } catch (error) {
    await connection?.rollback();
    throw error;
  } finally {
    connection?.release();
    await pool.end();
  }
}

async function upsertQuestionBank(
  connection: PoolConnection,
  questionBank: LoadedQuestionBank,
): Promise<number> {
  const [result] = await connection.execute<ResultSetHeader>(
    `INSERT INTO question_banks (exam_id, title, source_url)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE
       id = LAST_INSERT_ID(id),
       title = VALUES(title),
       source_url = VALUES(source_url)`,
    [questionBank.examId, questionBank.title, questionBank.sourceUrl],
  );

  return Number(result.insertId);
}

function isDirectExecution(): boolean {
  return typeof process.argv[1] === 'string'
    && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
}

if (isDirectExecution()) {
  try {
    await runAiTrainerQuestionBankSync();
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(`AI trainer question bank sync failed: ${errorMessage}`);
    process.exitCode = 1;
  }
}

async function syncQuestions(
  connection: PoolConnection,
  bankId: number,
  questions: Question[],
  classificationItemsToSync: QuestionClassification[],
): Promise<void> {
  const classificationByQuestionNumber = new Map(
    classificationItemsToSync.map((classificationItem) => [
      classificationItem.questionNumber,
      classificationItem,
    ]),
  );

  for (const question of questions) {
    const classification = classificationByQuestionNumber.get(question.questionNumber);
    if (!classification) {
      throw new Error(`Missing classification for question ${question.questionNumber}`);
    }

    const chapterId = await ensureChapter(connection, classification.chapter);
    const knowledgePointId = await ensureKnowledgePoint(connection, chapterId, classification.knowledgePoint);
    const questionId = await upsertQuestion(connection, bankId, chapterId, knowledgePointId, question, classification);

    await refreshQuestionChildren(connection, questionId, question, classification.tags);
  }
}

async function ensureChapter(connection: PoolConnection, chapterName: string): Promise<number> {
  await connection.execute('INSERT IGNORE INTO chapters (name) VALUES (?)', [chapterName]);
  const [rows] = await connection.query('SELECT id FROM chapters WHERE name = ? LIMIT 1', [chapterName]);
  return Number((rows as Array<{ id: number }>)[0]?.id);
}

async function ensureKnowledgePoint(
  connection: PoolConnection,
  chapterId: number,
  knowledgePointName: string,
): Promise<number> {
  await connection.execute(
    'INSERT IGNORE INTO knowledge_points (chapter_id, name) VALUES (?, ?)',
    [chapterId, knowledgePointName],
  );
  const [rows] = await connection.query(
    'SELECT id FROM knowledge_points WHERE chapter_id = ? AND name = ? LIMIT 1',
    [chapterId, knowledgePointName],
  );
  return Number((rows as Array<{ id: number }>)[0]?.id);
}

async function upsertQuestion(
  connection: PoolConnection,
  bankId: number,
  chapterId: number,
  knowledgePointId: number,
  question: Question,
  classification: QuestionClassification,
): Promise<number> {
  const [result] = await connection.execute<ResultSetHeader>(
    `INSERT INTO questions
     (bank_id, question_number, type, question_text, question_html, reference_answer, answer_text,
      answer_html, explanation, explanation_html, answer_constraint, chapter_id, knowledge_point_id,
      difficulty, source_type)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       id = LAST_INSERT_ID(id),
       type = VALUES(type),
       question_text = VALUES(question_text),
       question_html = VALUES(question_html),
       reference_answer = VALUES(reference_answer),
       answer_text = VALUES(answer_text),
       answer_html = VALUES(answer_html),
       explanation = VALUES(explanation),
       explanation_html = VALUES(explanation_html),
       answer_constraint = VALUES(answer_constraint),
       chapter_id = VALUES(chapter_id),
       knowledge_point_id = VALUES(knowledge_point_id),
       difficulty = VALUES(difficulty),
       source_type = VALUES(source_type)`,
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
      AI_TRAINER_SOURCE_TYPE,
    ],
  );

  return Number(result.insertId);
}

async function refreshQuestionChildren(
  connection: PoolConnection,
  questionId: number,
  question: Question,
  tags: string[],
): Promise<void> {
  await connection.execute('DELETE FROM question_tag_map WHERE question_id = ?', [questionId]);
  await connection.execute('DELETE FROM question_images WHERE question_id = ?', [questionId]);
  await connection.execute('DELETE FROM question_options WHERE question_id = ?', [questionId]);

  for (const [optionIndex, option] of question.options.entries()) {
    await connection.execute(
      `INSERT INTO question_options
       (question_id, option_key, option_text, option_html, is_reference, sort_order)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [questionId, option.key, option.text, option.html, option.isReference ? 1 : 0, optionIndex],
    );
  }

  for (const image of question.images) {
    await connection.execute(
      `INSERT INTO question_images (question_id, field_name, url, relative_path, local_path, public_path)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [questionId, image.field, image.url, image.relativePath, image.localPath, image.publicPath],
    );
  }

  for (const tag of tags) {
    await connection.execute('INSERT IGNORE INTO question_tags (name) VALUES (?)', [tag]);
    const [rows] = await connection.query('SELECT id FROM question_tags WHERE name = ? LIMIT 1', [tag]);
    const tagId = Number((rows as Array<{ id: number }>)[0]?.id);
    await connection.execute(
      'INSERT IGNORE INTO question_tag_map (question_id, tag_id) VALUES (?, ?)',
      [questionId, tagId],
    );
  }
}

async function verifyQuestionBank(
  connection: PoolConnection,
  bankId: number,
  expectedQuestionCount: number,
): Promise<void> {
  const [rows] = await connection.query(
    'SELECT COUNT(*) AS count_value FROM questions WHERE bank_id = ?',
    [bankId],
  );
  const questionCount = Number((rows as Array<{ count_value: number }>)[0]?.count_value);

  if (questionCount !== expectedQuestionCount) {
    throw new Error(`AI trainer question count mismatch: expected ${expectedQuestionCount}, received ${questionCount}`);
  }
}

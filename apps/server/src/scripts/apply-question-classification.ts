import mysql, { type Pool, type PoolConnection, type ResultSetHeader } from 'mysql2/promise';
import { COURSEWARE_CHAPTERS } from '@xqq-study/shared';
import { loadConfig } from '../config.js';
import type { QuestionClassification } from '../core/types.js';
import { projectFileExists, readProjectTextFile } from '../core/project-files.js';
import { safeJsonParse } from '../utils/security-utils.js';
import { QUESTION_BANK_CONSTANTS } from '../constants.js';
import { CLASSIFICATION_FILE } from './paths.js';

const config = loadConfig();
const classification = loadClassification();
validateClassificationItems(classification);

const pool = mysql.createPool({
  ...config.database,
  charset: 'utf8mb4',
  waitForConnections: true,
  connectionLimit: 5,
  multipleStatements: false,
});

try {
  const result = await applyQuestionClassification(pool, classification);
  console.log(JSON.stringify({
    matchedQuestionCount: result.matchedQuestionCount,
    chapterCount: result.chapterCount,
    staleQuestionCount: result.staleQuestionCount,
  }));
} finally {
  await pool.end();
}

function loadClassification(): QuestionClassification[] {
  if (!projectFileExists(CLASSIFICATION_FILE)) {
    throw new Error(`classification file not found: ${CLASSIFICATION_FILE.pathname}`);
  }
  return safeJsonParse(readProjectTextFile(CLASSIFICATION_FILE)) as QuestionClassification[];
}

function validateClassificationItems(classificationItems: QuestionClassification[]): void {
  if (classificationItems.length !== QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS) {
    throw new Error(`classification count mismatch: expected ${QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS}, received ${classificationItems.length}`);
  }

  const expectedChapters = new Set<string>(COURSEWARE_CHAPTERS);
  const seenQuestionNumbers = new Set<number>();
  for (const classificationItem of classificationItems) {
    if (
      !Number.isInteger(classificationItem.questionNumber)
      || classificationItem.questionNumber < 1
      || classificationItem.questionNumber > QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS
    ) {
      throw new Error(`classification uses invalid question number: ${classificationItem.questionNumber}`);
    }
    if (seenQuestionNumbers.has(classificationItem.questionNumber)) {
      throw new Error(`classification duplicates question ${classificationItem.questionNumber}`);
    }
    if (!expectedChapters.has(classificationItem.chapter)) {
      throw new Error(`classification uses invalid chapter for question ${classificationItem.questionNumber}`);
    }
    if (classificationItem.knowledgePoint.trim().length === 0) {
      throw new Error(`classification has empty knowledge point for question ${classificationItem.questionNumber}`);
    }
    seenQuestionNumbers.add(classificationItem.questionNumber);
  }
}

async function applyQuestionClassification(
  pool: Pool,
  classificationItems: QuestionClassification[],
): Promise<{ matchedQuestionCount: number; chapterCount: number; staleQuestionCount: number }> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const bankId = await resolveQuestionBankId(connection);
    let matchedQuestionCount = 0;

    for (const classificationItem of classificationItems) {
      const chapterId = await ensureChapter(connection, classificationItem.chapter);
      const knowledgePointId = await ensureKnowledgePoint(connection, chapterId, classificationItem.knowledgePoint);
      const [updateResult] = await connection.execute<ResultSetHeader>(
        `UPDATE questions
         SET chapter_id = ?, knowledge_point_id = ?, difficulty = ?
         WHERE bank_id = ? AND question_number = ?`,
        [chapterId, knowledgePointId, classificationItem.difficulty, bankId, classificationItem.questionNumber],
      );
      if (Number(updateResult.affectedRows) === 0) {
        await assertQuestionExists(connection, bankId, classificationItem.questionNumber);
      }
      matchedQuestionCount += 1;
    }

    await deleteUnusedKnowledgePoints(connection);
    await deleteUnusedChapters(connection);
    const chapterCount = await countActiveChapters(connection, bankId);
    const staleQuestionCount = await countQuestionsOutsideClassification(connection, bankId);

    if (matchedQuestionCount !== classificationItems.length) {
      throw new Error(`classification update mismatch: expected ${classificationItems.length}, matched ${matchedQuestionCount}`);
    }
    if (chapterCount !== new Set(classificationItems.map((item) => item.chapter)).size) {
      throw new Error(`active chapter count mismatch: expected ${new Set(classificationItems.map((item) => item.chapter)).size}, received ${chapterCount}`);
    }
    if (staleQuestionCount !== 0) {
      throw new Error(`questions with stale chapters remain: ${staleQuestionCount}`);
    }

    await connection.commit();
    return { matchedQuestionCount, chapterCount, staleQuestionCount };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function resolveQuestionBankId(connection: PoolConnection): Promise<number> {
  const [rows] = await connection.query(
    'SELECT id FROM question_banks ORDER BY id ASC LIMIT 1',
  );
  const bankId = (rows as Array<{ id: number }>)[0]?.id;
  if (!bankId) {
    throw new Error('question bank not found');
  }
  return Number(bankId);
}

async function assertQuestionExists(connection: PoolConnection, bankId: number, questionNumber: number): Promise<void> {
  const [rows] = await connection.query(
    'SELECT id FROM questions WHERE bank_id = ? AND question_number = ? LIMIT 1',
    [bankId, questionNumber],
  );
  if (!(rows as Array<{ id: number }>)[0]?.id) {
    throw new Error(`question not found for classification: ${questionNumber}`);
  }
}

async function ensureChapter(connection: PoolConnection, chapterName: string): Promise<number> {
  await connection.execute('INSERT IGNORE INTO chapters (name) VALUES (?)', [chapterName]);
  const [rows] = await connection.query(
    'SELECT id FROM chapters WHERE name = ? LIMIT 1',
    [chapterName],
  );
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

async function deleteUnusedKnowledgePoints(connection: PoolConnection): Promise<void> {
  await connection.execute(`
    DELETE kp
    FROM knowledge_points kp
    LEFT JOIN questions q ON q.knowledge_point_id = kp.id
    WHERE q.id IS NULL
  `);
}

async function deleteUnusedChapters(connection: PoolConnection): Promise<void> {
  await connection.execute(`
    DELETE c
    FROM chapters c
    LEFT JOIN questions q ON q.chapter_id = c.id
    LEFT JOIN knowledge_points kp ON kp.chapter_id = c.id
    WHERE q.id IS NULL AND kp.id IS NULL
  `);
}

async function countActiveChapters(connection: PoolConnection, bankId: number): Promise<number> {
  const [rows] = await connection.query(
    `SELECT COUNT(DISTINCT c.id) AS count_value
     FROM questions q
     JOIN chapters c ON c.id = q.chapter_id
     WHERE q.bank_id = ?`,
    [bankId],
  );
  return Number((rows as Array<{ count_value: number }>)[0]?.count_value ?? 0);
}

async function countQuestionsOutsideClassification(connection: PoolConnection, bankId: number): Promise<number> {
  const expectedChapters = new Set(classification.map((item) => item.chapter));
  const [rows] = await connection.query(
    `SELECT c.name AS chapter_name, COUNT(q.id) AS question_count
     FROM questions q
     JOIN chapters c ON c.id = q.chapter_id
     WHERE q.bank_id = ?
     GROUP BY c.name`,
    [bankId],
  );
  return (rows as Array<{ chapter_name: string; question_count: number }>)
    .filter((row) => !expectedChapters.has(row.chapter_name))
    .reduce((totalCount, row) => totalCount + Number(row.question_count), 0);
}

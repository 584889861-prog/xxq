import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { loadConfig } from '../config.js';
import { createMySqlPool } from '../db/connection.js';
import { logger } from '../infra/logger.js';

interface QuestionExplanationUpdateFile {
  version: number;
  examId: number;
  total: number;
  updates: QuestionExplanationUpdate[];
}

interface QuestionExplanationUpdate {
  questionNumber: number;
  explanation: string;
  explanationHtml: string;
}

interface CountRow extends RowDataPacket {
  count_value: number;
}

const EXPECTED_UPDATE_VERSION = 1;
const EXPECTED_UPDATE_COUNT = 910;
const REQUIRED_HEADINGS = ['考点：', '选项区别：', '为什么这样选：', '记忆方法：', '易错点：'] as const;
const DEFAULT_UPDATE_FILE_PATH = 'deploy/question-explanation-updates.json';

async function main(): Promise<void> {
  const updateFile = await readQuestionExplanationUpdateFile();
  validateUpdateFile(updateFile);

  const config = loadConfig();
  const pool = createMySqlPool(config.database);
  let connection: PoolConnection | undefined;

  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    for (const update of updateFile.updates) {
      const [result] = await connection.execute<ResultSetHeader>(
        `UPDATE questions q
         INNER JOIN question_banks qb ON qb.id = q.bank_id
         SET q.explanation = ?, q.explanation_html = ?
         WHERE qb.exam_id = ? AND q.question_number = ?`,
        [update.explanation, update.explanationHtml, updateFile.examId, update.questionNumber],
      );

      if (result.affectedRows !== 1) {
        throw new Error(`Question ${update.questionNumber} update affected ${result.affectedRows} rows`);
      }
    }

    await verifyAppliedUpdates(connection, updateFile.examId);
    await connection.commit();

    logger.info({ questionCount: updateFile.updates.length }, 'question explanations applied');
  } catch (error) {
    await connection?.rollback();
    throw error;
  } finally {
    connection?.release();
    await pool.end();
  }
}

async function readQuestionExplanationUpdateFile(): Promise<QuestionExplanationUpdateFile> {
  const updateFilePath = path.resolve(process.cwd(), process.env.QUESTION_EXPLANATION_UPDATE_FILE ?? DEFAULT_UPDATE_FILE_PATH);
  const updateFileText = await readFile(updateFilePath, 'utf8');
  return JSON.parse(updateFileText) as QuestionExplanationUpdateFile;
}

function validateUpdateFile(updateFile: QuestionExplanationUpdateFile): void {
  if (updateFile.version !== EXPECTED_UPDATE_VERSION) {
    throw new Error(`Unsupported question explanation update version: ${updateFile.version}`);
  }

  if (updateFile.total !== EXPECTED_UPDATE_COUNT || updateFile.updates.length !== EXPECTED_UPDATE_COUNT) {
    throw new Error(`Question explanation update count mismatch: expected ${EXPECTED_UPDATE_COUNT}, received ${updateFile.updates.length}`);
  }

  const seenQuestionNumbers = new Set<number>();
  for (const update of updateFile.updates) {
    if (!Number.isInteger(update.questionNumber) || update.questionNumber < 1) {
      throw new Error(`Invalid question number in explanation update: ${String(update.questionNumber)}`);
    }

    if (seenQuestionNumbers.has(update.questionNumber)) {
      throw new Error(`Duplicate question explanation update: ${update.questionNumber}`);
    }
    seenQuestionNumbers.add(update.questionNumber);

    validateExplanationText(update.questionNumber, update.explanation);
    validateExplanationHtml(update.questionNumber, update.explanationHtml);
  }
}

function validateExplanationText(questionNumber: number, explanation: string): void {
  const trimmedExplanation = explanation.trim();
  if (trimmedExplanation.length < 160) {
    throw new Error(`Question ${questionNumber} explanation is too short`);
  }

  for (const heading of REQUIRED_HEADINGS) {
    if (!trimmedExplanation.includes(heading)) {
      throw new Error(`Question ${questionNumber} explanation misses heading ${heading}`);
    }
  }

  if (/参考答案|回答正确|回答错误/u.test(trimmedExplanation)) {
    throw new Error(`Question ${questionNumber} explanation repeats answer labels`);
  }
}

function validateExplanationHtml(questionNumber: number, explanationHtml: string): void {
  if (typeof explanationHtml !== 'string') {
    throw new Error(`Question ${questionNumber} explanationHtml is invalid`);
  }

  const textWithoutImages = explanationHtml
    .replace(/<img\b[^>]*>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&nbsp;/giu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();

  if (textWithoutImages) {
    throw new Error(`Question ${questionNumber} explanationHtml contains non-image text`);
  }
}

async function verifyAppliedUpdates(connection: PoolConnection, examId: number): Promise<void> {
  const [rows] = await connection.query<CountRow[]>(
    `SELECT COUNT(*) AS count_value
     FROM questions q
     INNER JOIN question_banks qb ON qb.id = q.bank_id
     WHERE qb.exam_id = ?
       AND q.explanation LIKE '%考点：%'
       AND q.explanation LIKE '%选项区别：%'
       AND q.explanation LIKE '%为什么这样选：%'
       AND q.explanation LIKE '%记忆方法：%'
       AND q.explanation LIKE '%易错点：%'`,
    [examId],
  );
  const updatedQuestionCount = Number(rows[0]?.count_value ?? 0);

  if (updatedQuestionCount !== EXPECTED_UPDATE_COUNT) {
    throw new Error(`Question explanation verification failed: expected ${EXPECTED_UPDATE_COUNT}, received ${updatedQuestionCount}`);
  }
}

void main().catch((error: unknown) => {
  logger.fatal({ error }, 'failed to apply question explanations');
  process.exitCode = 1;
});

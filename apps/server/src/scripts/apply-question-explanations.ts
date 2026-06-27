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
  referenceAnswer?: string;
  answerText?: string;
  answerHtml?: string;
  optionTextCorrections?: QuestionOptionTextCorrection[];
}

interface QuestionOptionTextCorrection {
  key: string;
  text: string;
  html?: string;
}

interface CountRow extends RowDataPacket {
  count_value: number;
}

const EXPECTED_UPDATE_VERSION = 1;
const MIN_QUESTION_NUMBER = 1;
const MAX_QUESTION_NUMBER = 910;
const REQUIRED_HEADINGS = ['考点：', '选项区别：', '为什么这样选：', '记忆方法：', '易错点：'] as const;
const BANNED_EMPTY_PHRASES = [
  '符合题干限定范围',
  '超出范围或条件不完整',
  '对象、动作和场景',
  '对象、条件或动作少了一环',
  '最贴合题干限定',
  '范围或条件不满足',
  '表述可成立，用来排除',
  '题干整句成立才选',
] as const;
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
      const updateFields = ['q.explanation = ?', 'q.explanation_html = ?'];
      const updateValues: unknown[] = [update.explanation, update.explanationHtml];
      addOptionalUpdateField(updateFields, updateValues, 'q.reference_answer', update.referenceAnswer);
      addOptionalUpdateField(updateFields, updateValues, 'q.answer_text', update.answerText);
      addOptionalUpdateField(updateFields, updateValues, 'q.answer_html', update.answerHtml);

      const [result] = await connection.query<ResultSetHeader>(
        `UPDATE questions q
         INNER JOIN question_banks qb ON qb.id = q.bank_id
         SET ${updateFields.join(', ')}
         WHERE qb.exam_id = ? AND q.question_number = ?`,
        [...updateValues, updateFile.examId, update.questionNumber],
      );

      if (result.affectedRows !== 1) {
        throw new Error(`Question ${update.questionNumber} update affected ${result.affectedRows} rows`);
      }

      await applyOptionTextCorrections(connection, updateFile.examId, update);
    }

    await verifyAppliedUpdates(connection, updateFile.examId, updateFile.updates.map((update) => update.questionNumber));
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

function addOptionalUpdateField(updateFields: string[], updateValues: unknown[], fieldName: string, value: string | undefined): void {
  if (value === undefined) {
    return;
  }

  updateFields.push(`${fieldName} = ?`);
  updateValues.push(value);
}

async function applyOptionTextCorrections(connection: PoolConnection, examId: number, update: QuestionExplanationUpdate): Promise<void> {
  if (!update.optionTextCorrections?.length) {
    return;
  }

  for (const correction of update.optionTextCorrections) {
    const updateFields = ['option_text = ?'];
    const updateValues: unknown[] = [correction.text];
    addOptionalUpdateField(updateFields, updateValues, 'option_html', correction.html);

    const [result] = await connection.query<ResultSetHeader>(
      `UPDATE question_options qo
       INNER JOIN questions q ON q.id = qo.question_id
       INNER JOIN question_banks qb ON qb.id = q.bank_id
       SET ${updateFields.join(', ')}
       WHERE qb.exam_id = ? AND q.question_number = ? AND qo.option_key = ?`,
      [...updateValues, examId, update.questionNumber, correction.key],
    );

    if (result.affectedRows !== 1) {
      throw new Error(`Question ${update.questionNumber} option ${correction.key} correction affected ${result.affectedRows} rows`);
    }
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

  if (!Number.isInteger(updateFile.total) || updateFile.total < 1 || updateFile.total > MAX_QUESTION_NUMBER) {
    throw new Error(`Invalid question explanation update total: ${String(updateFile.total)}`);
  }

  if (updateFile.total !== updateFile.updates.length) {
    throw new Error(`Question explanation update count mismatch: declared ${updateFile.total}, received ${updateFile.updates.length}`);
  }

  const seenQuestionNumbers = new Set<number>();
  for (const update of updateFile.updates) {
    if (!Number.isInteger(update.questionNumber) || update.questionNumber < MIN_QUESTION_NUMBER || update.questionNumber > MAX_QUESTION_NUMBER) {
      throw new Error(`Invalid question number in explanation update: ${String(update.questionNumber)}`);
    }

    if (seenQuestionNumbers.has(update.questionNumber)) {
      throw new Error(`Duplicate question explanation update: ${update.questionNumber}`);
    }
    seenQuestionNumbers.add(update.questionNumber);

    validateExplanationText(update.questionNumber, update.explanation);
    validateExplanationHtml(update.questionNumber, update.explanationHtml);
    validateOptionalUpdateFields(update);
  }
}

function validateOptionalUpdateFields(update: QuestionExplanationUpdate): void {
  for (const fieldName of ['referenceAnswer', 'answerText', 'answerHtml'] as const) {
    if (update[fieldName] !== undefined && typeof update[fieldName] !== 'string') {
      throw new Error(`Question ${update.questionNumber} ${fieldName} is invalid`);
    }
  }

  if (update.optionTextCorrections === undefined) {
    return;
  }

  if (!Array.isArray(update.optionTextCorrections)) {
    throw new Error(`Question ${update.questionNumber} optionTextCorrections is invalid`);
  }

  for (const correction of update.optionTextCorrections) {
    if (typeof correction.key !== 'string' || typeof correction.text !== 'string') {
      throw new Error(`Question ${update.questionNumber} option correction is invalid`);
    }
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

  for (const phrase of BANNED_EMPTY_PHRASES) {
    if (trimmedExplanation.includes(phrase)) {
      throw new Error(`Question ${questionNumber} explanation contains empty phrase: ${phrase}`);
    }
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

async function verifyAppliedUpdates(connection: PoolConnection, examId: number, questionNumbers: number[]): Promise<void> {
  if (questionNumbers.length === 0) {
    throw new Error('Question explanation update has no question numbers');
  }

  const questionNumberPlaceholders = questionNumbers.map(() => '?').join(', ');
  const [rows] = await connection.query<CountRow[]>(
    `SELECT COUNT(DISTINCT q.id) AS count_value
     FROM questions q
     INNER JOIN question_banks qb ON qb.id = q.bank_id
     WHERE qb.exam_id = ?
       AND q.question_number IN (${questionNumberPlaceholders})
       AND q.explanation LIKE '%考点：%'
       AND q.explanation LIKE '%选项区别：%'
       AND q.explanation LIKE '%为什么这样选：%'
       AND q.explanation LIKE '%记忆方法：%'
       AND q.explanation LIKE '%易错点：%'`,
    [examId, ...questionNumbers],
  );
  const updatedQuestionCount = Number(rows[0]?.count_value ?? 0);

  if (updatedQuestionCount !== questionNumbers.length) {
    throw new Error(`Question explanation verification failed: expected ${questionNumbers.length}, received ${updatedQuestionCount}`);
  }
}

void main().catch((error: unknown) => {
  logger.fatal({ error }, 'failed to apply question explanations');
  process.exitCode = 1;
});

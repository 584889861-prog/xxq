import type { Pool, PoolConnection } from 'mysql2/promise';
import { describe, expect, it, vi } from 'vitest';
import { createMySqlRepository } from '../src/db/mysql-repository.js';

const ACTIVE_AI_QUESTION_BANK_EXAM_ID = 2026070501;
const ACTIVE_AI_QUESTION_BANK_DATABASE_ID = 2;
const HISTORICAL_HCIP_QUESTION_BANK_DATABASE_ID = 1;
const TEST_USER_ID = 1;
const AI_QUESTION_ID = 101;
const HCIP_QUESTION_ID = 201;
const AI_ONLY_SESSION_ID = 11;
const HCIP_ONLY_SESSION_ID = 12;
const MIXED_SESSION_ID = 13;

interface SqlCall {
  sql: string;
  params: unknown[];
}

function normalizeSql(sql: string): string {
  return sql.replace(/\s+/gu, ' ').trim();
}

function createResetPracticeProgressPool(): { pool: Pool; executeCalls: SqlCall[] } {
  const executeCalls: SqlCall[] = [];
  const connection = {
    beginTransaction: vi.fn(async () => undefined),
    commit: vi.fn(async () => undefined),
    rollback: vi.fn(async () => undefined),
    release: vi.fn(),
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      const normalizedSql = normalizeSql(sql);
      if (normalizedSql.includes('FROM practice_sessions ps')) {
        return [[
          { id: AI_ONLY_SESSION_ID, question_ids: JSON.stringify([AI_QUESTION_ID]) },
          { id: HCIP_ONLY_SESSION_ID, question_ids: JSON.stringify([HCIP_QUESTION_ID]) },
          { id: MIXED_SESSION_ID, question_ids: JSON.stringify([AI_QUESTION_ID, HCIP_QUESTION_ID]) },
        ], []];
      }
      if (normalizedSql.includes('FROM questions q')
        && normalizedSql.includes('JOIN question_banks qb')) {
        return [[{ question_id: AI_QUESTION_ID }], []];
      }
      if (normalizedSql.includes('FROM answer_records ar')) {
        return [[], []];
      }
      throw new Error(`Unexpected query: ${normalizedSql}; params=${JSON.stringify(params)}`);
    }),
    execute: vi.fn(async (sql: string, params: unknown[] = []) => {
      executeCalls.push({ sql: normalizeSql(sql), params });
      return [{ affectedRows: 1 }, []];
    }),
  } as unknown as PoolConnection;
  const pool = {
    getConnection: vi.fn(async () => connection),
  } as unknown as Pool;
  return { pool, executeCalls };
}

function createStudyPlanScopePool(): { pool: Pool; executeCalls: SqlCall[] } {
  const executeCalls: SqlCall[] = [];
  const historicalStudyPlanRow = {
    exam_name: 'HCIP-Security',
    question_bank_id: HISTORICAL_HCIP_QUESTION_BANK_DATABASE_ID,
    exam_date: new Date('2026-08-12T00:00:00.000Z'),
    daily_goal: 30,
    target_score: 85,
    reminder_time: '20:30',
    total_questions: 910,
    daily_minutes_weekday: 120,
    daily_minutes_weekend: 180,
    base_level: 'zero',
    plan_intensity: 'standard',
    second_round: 0,
    mock_exam_enabled: 1,
    updated_at: new Date('2026-07-13T00:00:00.000Z'),
  };
  const pool = {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      const normalizedSql = normalizeSql(sql);
      if (normalizedSql.includes('FROM study_plans')) {
        const isActiveQuestionBankQuery = params.includes(ACTIVE_AI_QUESTION_BANK_EXAM_ID);
        return [isActiveQuestionBankQuery ? [] : [historicalStudyPlanRow], []];
      }
      if (normalizedSql.includes('FROM question_banks')) {
        return [[{ id: ACTIVE_AI_QUESTION_BANK_DATABASE_ID }], []];
      }
      throw new Error(`Unexpected query: ${normalizedSql}; params=${JSON.stringify(params)}`);
    }),
    execute: vi.fn(async (sql: string, params: unknown[] = []) => {
      executeCalls.push({ sql: normalizeSql(sql), params });
      return [{ affectedRows: 1 }, []];
    }),
  } as unknown as Pool;
  return { pool, executeCalls };
}

function createPracticeSessionScopePool(): Pool {
  const historicalPracticeSessionRow = {
    id: HCIP_ONLY_SESSION_ID,
    mode: 'sequential',
    question_ids: JSON.stringify([HCIP_QUESTION_ID]),
    created_at: new Date('2026-07-13T00:00:00.000Z'),
  };
  return {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      const normalizedSql = normalizeSql(sql);
      if (!normalizedSql.includes('practice_sessions')) {
        throw new Error(`Unexpected query: ${normalizedSql}; params=${JSON.stringify(params)}`);
      }
      const isActiveQuestionBankQuery = params.includes(ACTIVE_AI_QUESTION_BANK_EXAM_ID);
      return [isActiveQuestionBankQuery ? [] : [historicalPracticeSessionRow], []];
    }),
  } as unknown as Pool;
}

describe('MySqlRepository', () => {
  it('filters an HCIP practice session in the data-source query for the active AI scope', async () => {
    const pool = createPracticeSessionScopePool();
    const repository = createMySqlRepository(pool);

    const session = await repository.getPracticeSession(TEST_USER_ID, HCIP_ONLY_SESSION_ID, {
      questionBankExamId: ACTIVE_AI_QUESTION_BANK_EXAM_ID,
    });

    expect(session).toBeNull();
    const executedSql = normalizeSql(String(vi.mocked(pool.query).mock.calls[0]?.[0] ?? ''));
    expect(executedSql).toContain('JSON_CONTAINS');
    expect(executedSql).not.toContain('JSON_TABLE');
  });

  it('scopes exam sessions with MariaDB-compatible JSON predicates', async () => {
    const query = vi.fn(async () => [[], []]);
    const pool = { query } as unknown as Pool;
    const repository = createMySqlRepository(pool);

    const questions = await repository.getExamQuestions(TEST_USER_ID, 77, {
      questionBankExamId: ACTIVE_AI_QUESTION_BANK_EXAM_ID,
    });

    expect(questions).toEqual([]);
    const executedSql = normalizeSql(String(query.mock.calls[0]?.[0] ?? ''));
    expect(executedSql).toContain('JSON_VALID');
    expect(executedSql).toContain('JSON_LENGTH');
    expect(executedSql).toContain('JSON_CONTAINS');
    expect(executedSql).not.toContain('JSON_TABLE');
    expect(query.mock.calls[0]?.[1]).toEqual([
      77,
      TEST_USER_ID,
      ACTIVE_AI_QUESTION_BANK_EXAM_ID,
    ]);
  });

  it('deletes AI-only sessions, preserves HCIP-only sessions, and trims legacy mixed sessions', async () => {
    const { pool, executeCalls } = createResetPracticeProgressPool();
    const repository = createMySqlRepository(pool);

    await repository.resetPracticeProgress(TEST_USER_ID, {
      questionBankExamId: ACTIVE_AI_QUESTION_BANK_EXAM_ID,
    });

    const deleteSessionCall = executeCalls.find((call) => call.sql.startsWith('DELETE FROM practice_sessions'));
    expect(deleteSessionCall?.params).toEqual([TEST_USER_ID, AI_ONLY_SESSION_ID]);
    const updateMixedSessionCall = executeCalls.find((call) => call.sql.startsWith('UPDATE practice_sessions'));
    expect(updateMixedSessionCall?.params).toEqual([
      JSON.stringify([HCIP_QUESTION_ID]),
      TEST_USER_ID,
      MIXED_SESSION_ID,
    ]);
    expect(executeCalls.some((call) => call.params.includes(HCIP_ONLY_SESSION_ID))).toBe(false);
  });

  it('filters historical study plans by the active question-bank exam id', async () => {
    const { pool } = createStudyPlanScopePool();
    const repository = createMySqlRepository(pool);

    const plan = await repository.getStudyPlan(TEST_USER_ID, {
      questionBankExamId: ACTIVE_AI_QUESTION_BANK_EXAM_ID,
    });

    expect(plan).toBeNull();
  });

  it('rejects a study plan question-bank id outside the active exam scope', async () => {
    const { pool, executeCalls } = createStudyPlanScopePool();
    const repository = createMySqlRepository(pool);

    await expect(repository.upsertStudyPlan(TEST_USER_ID, {
      examName: 'HCIP-Security',
      questionBankId: HISTORICAL_HCIP_QUESTION_BANK_DATABASE_ID,
      examDate: '2026-08-12',
      dailyGoal: 30,
      targetScore: 85,
      totalQuestions: 500,
    }, {
      questionBankExamId: ACTIVE_AI_QUESTION_BANK_EXAM_ID,
    })).rejects.toThrow('学习计划题库与当前题库不匹配');
    expect(executeCalls).toEqual([]);
  });
});

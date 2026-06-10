import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Pool, PoolConnection } from 'mysql2/promise';
import { executeStatement, withTransaction } from '../src/db/sql-utils.js';
import { logger } from '../src/infra/logger.js';

function createConnectionMock(): PoolConnection {
  return {
    beginTransaction: vi.fn(async () => undefined),
    commit: vi.fn(async () => undefined),
    rollback: vi.fn(async () => undefined),
    release: vi.fn(),
  } as unknown as PoolConnection;
}

function createPoolMock(connection: PoolConnection): Pool {
  return {
    getConnection: vi.fn(async () => connection),
  } as unknown as Pool;
}

describe('sql utils', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('commits and releases a successful transaction', async () => {
    const connection = createConnectionMock();
    const pool = createPoolMock(connection);

    const result = await withTransaction(pool, async () => 'saved');

    expect(result).toBe('saved');
    expect(connection.beginTransaction).toHaveBeenCalledTimes(1);
    expect(connection.commit).toHaveBeenCalledTimes(1);
    expect(connection.rollback).not.toHaveBeenCalled();
    expect(connection.release).toHaveBeenCalledTimes(1);
  });

  it('rolls back and releases when a transaction operation fails', async () => {
    const connection = createConnectionMock();
    const pool = createPoolMock(connection);
    const transactionError = new Error('write failed');

    await expect(withTransaction(pool, async () => {
      throw transactionError;
    })).rejects.toThrow(transactionError);

    expect(connection.beginTransaction).toHaveBeenCalledTimes(1);
    expect(connection.commit).not.toHaveBeenCalled();
    expect(connection.rollback).toHaveBeenCalledTimes(1);
    expect(connection.release).toHaveBeenCalledTimes(1);
  });

  it('logs slow execute statements with normalized SQL and params', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-10T00:00:00.000Z'));
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const executor = {
      execute: vi.fn(async () => {
        vi.setSystemTime(new Date('2026-06-10T00:00:00.150Z'));
        return [{}];
      }),
    };

    await executeStatement(
      executor,
      `UPDATE user_question_state
       SET answered_count = answered_count + ?
       WHERE user_id = ?`,
      [1, 7],
    );

    expect(warnSpy).toHaveBeenCalledWith(
      {
        durationMs: 150,
        sql: 'UPDATE user_question_state SET answered_count = answered_count + ? WHERE user_id = ?',
        params: [1, 7],
      },
      'slow query detected',
    );
  });
});

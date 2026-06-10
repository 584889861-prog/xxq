import type { Pool, PoolConnection } from 'mysql2/promise';
import { logger } from '../infra/logger.js';

type DbRow = Record<string, unknown>;
type DbExecutor = Pick<Pool, 'query' | 'execute'>;

const SLOW_QUERY_THRESHOLD_MS = 100;

/**
 * 执行查询并记录慢查询日志
 */
export async function queryRows(executor: DbExecutor, sql: string, params: unknown[] = []): Promise<DbRow[]> {
  const startedAt = Date.now();
  const [rows] = await executor.query(sql, params);
  logSlowQuery(sql, params, startedAt);
  return rows as DbRow[];
}

/**
 * 执行批量插入
 */
export async function executeBulkInsert(executor: DbExecutor, insertPrefix: string, rows: unknown[][]): Promise<void> {
  if (rows.length === 0) {
    return;
  }

  const columnPlaceholders = rows[0]?.map(() => '?').join(', ');
  if (!columnPlaceholders) {
    return;
  }

  const valuesSql = rows.map(() => `(${columnPlaceholders})`).join(', ');
  await executeStatement(executor, `${insertPrefix} VALUES ${valuesSql}`, rows.flat() as never[]);
}

/**
 * 执行 SQL 语句并记录慢查询日志（替代裸 executor.execute()）
 */
export async function executeStatement(
  executor: DbExecutor,
  sql: string,
  params: unknown[] = []
): Promise<void> {
  const startedAt = Date.now();
  await (executor.execute as any)(sql, params);
  logSlowQuery(sql, params, startedAt);
}

/**
 * 在事务中执行操作
 */
export async function withTransaction<T>(pool: Pool, operation: (connection: PoolConnection) => Promise<T>): Promise<T> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await operation(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * 记录慢查询日志
 */
function logSlowQuery(sql: string, params: unknown[], startedAt: number): void {
  const durationMs = Date.now() - startedAt;
  if (durationMs < SLOW_QUERY_THRESHOLD_MS) {
    return;
  }

  logger.warn({
    durationMs,
    sql: sql.replace(/\s+/gu, ' ').trim(),
    params,
  }, 'slow query detected');
}

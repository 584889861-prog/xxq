import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PoolConnection } from 'mysql2/promise';
import { loadConfig } from '../config.js';
import { createMySqlPool } from '../db/connection.js';
import { splitSqlStatements } from '../db/migrations/runner.js';
import { logger } from '../infra/logger.js';

const CONNECTION_QUESTION_FIX_FILE_NAME = '004-fix-connection-question-options.sql';

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createMySqlPool(config.database);
  let connection: PoolConnection | undefined;

  try {
    connection = await pool.getConnection();
    const migrationSql = await readConnectionQuestionFixSql();
    const statements = splitSqlStatements(migrationSql);

    await connection.beginTransaction();
    for (const statement of statements) {
      await connection.query(statement);
    }
    await connection.commit();

    logger.info({ statementCount: statements.length }, 'connection question options fixed');
  } catch (error) {
    await connection?.rollback();
    throw error;
  } finally {
    connection?.release();
    await pool.end();
  }
}

function readConnectionQuestionFixSql(): Promise<string> {
  const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
  const migrationPath = path.resolve(
    scriptDirectory,
    '..',
    'db',
    'migrations',
    CONNECTION_QUESTION_FIX_FILE_NAME,
  );

  return readFile(migrationPath, 'utf8');
}

void main().catch((error: unknown) => {
  logger.fatal({ error }, 'failed to fix connection question options');
  process.exitCode = 1;
});

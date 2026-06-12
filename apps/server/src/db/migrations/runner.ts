import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pool } from 'mysql2/promise';
import { logger } from '../../infra/logger.js';

const MIGRATION_TABLE_NAME = 'schema_migrations';
const SQL_FILE_EXTENSION = '.sql';
const SQL_LINE_COMMENT_PATTERN = /^\s*--.*$/u;

export async function runMigrations(pool: Pool, migrationsDir = defaultMigrationsDir()): Promise<void> {
  await ensureMigrationTable(pool);
  const appliedMigrationNames = await loadAppliedMigrationNames(pool);
  const migrationFileNames = (await readdir(migrationsDir))
    .filter((fileName) => fileName.endsWith(SQL_FILE_EXTENSION))
    .sort((leftFileName, rightFileName) => leftFileName.localeCompare(rightFileName));

  for (const migrationFileName of migrationFileNames) {
    if (appliedMigrationNames.has(migrationFileName)) {
      continue;
    }

    const migrationPath = path.join(migrationsDir, migrationFileName);
    const migrationSql = await readFile(migrationPath, 'utf8');
    await applyMigration(pool, migrationFileName, migrationSql);
  }
}

async function ensureMigrationTable(pool: Pool): Promise<void> {
  await pool.query(
    `CREATE TABLE IF NOT EXISTS ${MIGRATION_TABLE_NAME} (
      name VARCHAR(255) NOT NULL PRIMARY KEY,
      applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  );
}

async function loadAppliedMigrationNames(pool: Pool): Promise<Set<string>> {
  const [rows] = await pool.query(`SELECT name FROM ${MIGRATION_TABLE_NAME}`);
  return new Set((rows as Array<{ name: string }>).map((row) => row.name));
}

async function applyMigration(pool: Pool, migrationFileName: string, migrationSql: string): Promise<void> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    for (const statement of splitSqlStatements(migrationSql)) {
      await connection.query(statement);
    }
    await connection.query(`INSERT INTO ${MIGRATION_TABLE_NAME} (name) VALUES (?)`, [migrationFileName]);
    await connection.commit();
    logger.info({ migrationFileName }, 'database migration applied');
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export function splitSqlStatements(migrationSql: string): string[] {
  return migrationSql
    .split(/;\s*(?:\r?\n|$)/u)
    .map((statement) => statement
      .split(/\r?\n/u)
      .filter((line) => !SQL_LINE_COMMENT_PATTERN.test(line))
      .join('\n')
      .trim())
    .filter((statement) => statement.length > 0);
}

function defaultMigrationsDir(): string {
  return path.dirname(fileURLToPath(import.meta.url));
}

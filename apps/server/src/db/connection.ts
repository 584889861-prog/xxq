import MySQLSessionStoreFactory from 'express-mysql-session';
import session, { type Store } from 'express-session';
import mysql, { type Pool } from 'mysql2/promise';

export interface MySqlConnectionConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

const MYSQL_CONNECTION_LIMIT = 10;
const SESSION_TABLE_NAME = 'sessions';
const SESSION_EXPIRATION_CHECK_INTERVAL_MS = 15 * 60 * 1000;

export interface ClosableSessionStore extends Store {
  close?: () => Promise<void>;
}

export function createMySqlPool(config: MySqlConnectionConfig): Pool {
  return mysql.createPool({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database: config.database,
    charset: 'utf8mb4',
    waitForConnections: true,
    connectionLimit: MYSQL_CONNECTION_LIMIT,
    namedPlaceholders: false,
    multipleStatements: false,
  });
}

export function createMySqlSessionStore(pool: Pool, sessionExpirationMs: number): ClosableSessionStore {
  const MySQLSessionStore = MySQLSessionStoreFactory(session);
  const sessionStoreConnection = pool as unknown as ConstructorParameters<typeof MySQLSessionStore>[1];
  return new MySQLSessionStore({
    clearExpired: true,
    checkExpirationInterval: SESSION_EXPIRATION_CHECK_INTERVAL_MS,
    expiration: sessionExpirationMs,
    createDatabaseTable: true,
    endConnectionOnClose: false,
    charset: 'utf8mb4_bin',
    schema: {
      tableName: SESSION_TABLE_NAME,
    },
  }, sessionStoreConnection);
}

import { describe, expect, it } from 'vitest';
import { splitSqlStatements } from '../src/db/migrations/runner.js';

describe('migration runner', () => {
  it('keeps statements that follow leading SQL comments', () => {
    const statements = splitSqlStatements(`
      -- migration notes
      -- more notes
      UPDATE questions SET type = '连线' WHERE id = 1;

      -- cleanup stale options
      DELETE FROM question_options WHERE question_id = 1;
    `);

    expect(statements).toEqual([
      "UPDATE questions SET type = '连线' WHERE id = 1",
      'DELETE FROM question_options WHERE question_id = 1',
    ]);
  });
});

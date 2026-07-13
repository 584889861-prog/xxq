import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

import {
  createFinalizeQuestionContentCliForTesting,
} from '../finalize-cli.test-helper.mjs';

const [
  projectRoot,
  sourceCatalogPath,
  questionNumberText,
  mode,
  readyPath,
  releasePath,
] = process.argv.slice(2);
const sourceCatalog = JSON.parse(await readFile(sourceCatalogPath, 'utf8'));
const testDependencies = readyPath === '-' ? {} : {
  async afterLockAcquired() {
    await writeFile(readyPath, 'ready', 'utf8');
    for (;;) {
      try {
        await readFile(releasePath);
        return;
      } catch (error) {
        if (error?.code !== 'ENOENT') throw error;
      }
      await delay(25);
    }
  },
};
const runFinalization = createFinalizeQuestionContentCliForTesting({
  projectRoot,
  sourceCatalog,
}, testDependencies);

try {
  const result = await runFinalization({
    questionNumber: Number(questionNumberText),
    replace: mode === 'replace',
    check: mode === 'check',
  });
  process.stdout.write(`${JSON.stringify(result)}\n`);
} catch (error) {
  process.stderr.write(`${error?.code ?? 'UNKNOWN'}\n`);
  process.exitCode = 1;
}

import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

import {
  createFinalizeQuestionContentCliForTesting,
} from '../finalize-cli.test-helper.mjs';

const [
  projectRoot,
  sourceCatalogPath,
  questionNumberText,
  operation,
  crashPhase,
  readyPath,
] = process.argv.slice(2);
const sourceCatalog = JSON.parse(await readFile(sourceCatalogPath, 'utf8'));
const waitForForcedTermination = async () => {
  await writeFile(readyPath, 'ready', 'utf8');
  for (;;) await delay(60_000);
};
const runFinalization = createFinalizeQuestionContentCliForTesting({
  projectRoot,
  sourceCatalog,
}, {
  afterBackupCreated: crashPhase === 'after-backup' ? waitForForcedTermination : undefined,
  afterPublish: crashPhase === 'after-publish' ? waitForForcedTermination : undefined,
});

await runFinalization({
  questionNumber: Number(questionNumberText),
  replace: operation === 'replace',
});
process.exitCode = 87;

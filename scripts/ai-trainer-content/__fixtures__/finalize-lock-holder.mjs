import { writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

import {
  createQuestionFinalizationLockProviderForTesting,
} from '../finalize-lock.test-helper.mjs';

const [lockTargetPath, readyPath] = process.argv.slice(2);
const lockProvider = createQuestionFinalizationLockProviderForTesting({
  heartbeatMilliseconds: 1_000,
  staleMilliseconds: 2_000,
  acquisitionTimeoutMilliseconds: 1_000,
});
await lockProvider.acquire({ lockTargetPath });
await writeFile(readyPath, 'ready', 'utf8');
for (;;) await delay(60_000);

import { fileURLToPath } from 'node:url';

import {
  NATIVE_FINALIZATION_FILE_OPERATIONS,
  runFinalizeQuestionContentWithDependencies,
} from './finalize-cli.internal.mjs';
import {
  createQuestionFinalizationLockProvider,
} from './finalize-lock.internal.mjs';
import {
  finalizeReviewedQuestionContent,
} from './finalize.mjs';

const CANONICAL_PROJECT_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PRODUCTION_FINALIZATION_LOCK_PROVIDER = createQuestionFinalizationLockProvider({
  heartbeatMilliseconds: 10_000,
  staleMilliseconds: 30_000,
  acquisitionTimeoutMilliseconds: 5_000,
});
const PRODUCTION_FINALIZATION_HOOKS = Object.freeze({});

export function finalizeQuestionContent(finalizationOptions) {
  return runFinalizeQuestionContentWithDependencies(finalizationOptions, {
    projectRoot: CANONICAL_PROJECT_ROOT,
    finalizeReviewedQuestionContent,
    questionLockProvider: PRODUCTION_FINALIZATION_LOCK_PROVIDER,
    fileOperations: NATIVE_FINALIZATION_FILE_OPERATIONS,
    hooks: PRODUCTION_FINALIZATION_HOOKS,
  });
}

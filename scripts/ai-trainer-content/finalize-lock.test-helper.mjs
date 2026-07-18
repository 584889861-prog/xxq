import {
  createQuestionFinalizationLockProvider,
} from './finalize-lock.internal.mjs';

export function createQuestionFinalizationLockProviderForTesting(lockConfiguration) {
  return createQuestionFinalizationLockProvider(lockConfiguration);
}

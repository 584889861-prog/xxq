import {
  NATIVE_FINALIZATION_FILE_OPERATIONS,
  runFinalizeQuestionContentWithDependencies,
} from './finalize-cli.internal.mjs';
import {
  formatSafeFinalizeQuestionCliError,
  parseFinalizeQuestionCommandArguments,
} from './finalize-cli-contract.mjs';
import {
  createQuestionFinalizationLockProviderForTesting,
} from './finalize-lock.test-helper.mjs';
import {
  createFinalizeReviewedQuestionContentForTesting,
} from './finalize.test-helper.mjs';

export {
  formatSafeFinalizeQuestionCliError,
  parseFinalizeQuestionCommandArguments,
};

export function createFinalizeQuestionContentCliForTesting(
  validationContext,
  testDependencies = {},
) {
  const finalizeReviewedQuestionContent = createFinalizeReviewedQuestionContentForTesting(
    validationContext,
  );
  const questionLockProvider = testDependencies.questionLockProvider
    ?? createQuestionFinalizationLockProviderForTesting({
      heartbeatMilliseconds: 1_000,
      staleMilliseconds: 2_000,
      acquisitionTimeoutMilliseconds: 5_000,
      ...testDependencies.lockTiming,
    });
  const fileOperations = Object.freeze({
    ...NATIVE_FINALIZATION_FILE_OPERATIONS,
    ...testDependencies.fileOperations,
  });
  const hooks = Object.freeze({
    afterLockAcquired: testDependencies.afterLockAcquired,
    afterRecovery: testDependencies.afterRecovery,
    afterRecoveryMutation: testDependencies.afterRecoveryMutation,
    afterBackupCreated: testDependencies.afterBackupCreated,
    afterPublish: testDependencies.afterPublish,
    afterCommitTemporaryWritten: testDependencies.afterCommitTemporaryWritten,
  });
  return function finalizeQuestionContentForTesting(finalizationOptions) {
    return runFinalizeQuestionContentWithDependencies(finalizationOptions, {
      projectRoot: validationContext.projectRoot,
      finalizeReviewedQuestionContent,
      questionLockProvider,
      fileOperations,
      hooks,
    });
  };
}

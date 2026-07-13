import {
  finalizeReviewedQuestionContentWithDependencies,
} from './finalize.internal.mjs';

export function createFinalizeReviewedQuestionContentForTesting(validationContext) {
  return function finalizeReviewedQuestionContentForTesting(finalizationOptions = {}) {
    return finalizeReviewedQuestionContentWithDependencies(
      finalizationOptions,
      validationContext,
    );
  };
}

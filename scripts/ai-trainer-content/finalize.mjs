import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  finalizeReviewedQuestionContentWithDependencies,
} from './finalize.internal.mjs';

const CANONICAL_PROJECT_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CANONICAL_SOURCE_CATALOG = JSON.parse(readFileSync(
  new URL('../../data/ai-trainer-content/source-catalog.json', import.meta.url),
  'utf8',
));

export function finalizeReviewedQuestionContent(finalizationOptions = {}) {
  return finalizeReviewedQuestionContentWithDependencies(finalizationOptions, {
    projectRoot: CANONICAL_PROJECT_ROOT,
    sourceCatalog: CANONICAL_SOURCE_CATALOG,
  });
}

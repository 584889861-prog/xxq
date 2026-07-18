import { fileURLToPath } from 'node:url';
import { PROJECT_ROOT } from '../core/project-root.js';

export { PROJECT_ROOT };
export const RAW_BANK_FILE = new URL('xiaoqiqiao_1337_questions_with_images.json', PROJECT_ROOT);
export const AI_TRAINER_RAW_BANK_FILE = new URL('data/raw/ai_trainer_preliminary_500_questions.json', PROJECT_ROOT);
export const CLASSIFICATION_FILE = new URL('data/classified/question-classification.json', PROJECT_ROOT);
export const AI_TRAINER_CLASSIFICATION_FILE = new URL('data/classified/ai-trainer-question-classification.json', PROJECT_ROOT);
export const AI_TRAINER_STRUCTURED_EXPLANATIONS_FILE = new URL('data/compiled/ai-trainer-structured-explanations.json', PROJECT_ROOT);
export const AI_TRAINER_COMPILED_MANIFEST_FILE = new URL('data/ai-trainer-content/reports/compiled-manifest.json', PROJECT_ROOT);
export const AI_TRAINER_IMAGE_ROOT = new URL('data/raw/images/', PROJECT_ROOT);
export const AI_TRAINER_COMPILED_ARTIFACT_PATHS = Object.freeze({
  projectRootPath: fileURLToPath(PROJECT_ROOT),
  manifestPath: fileURLToPath(AI_TRAINER_COMPILED_MANIFEST_FILE),
  rawBankPath: fileURLToPath(AI_TRAINER_RAW_BANK_FILE),
  classificationPath: fileURLToPath(AI_TRAINER_CLASSIFICATION_FILE),
  structuredExplanationPath: fileURLToPath(AI_TRAINER_STRUCTURED_EXPLANATIONS_FILE),
  imageRootPath: fileURLToPath(AI_TRAINER_IMAGE_ROOT),
});
export const SCHEMA_FILE = new URL('../db/schema.sql', import.meta.url);

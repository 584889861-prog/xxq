import { PROJECT_ROOT } from '../core/project-root.js';

export { PROJECT_ROOT };
export const RAW_BANK_FILE = new URL('xiaoqiqiao_1337_questions_with_images.json', PROJECT_ROOT);
export const AI_TRAINER_RAW_BANK_FILE = new URL('data/raw/ai_trainer_preliminary_500_questions.json', PROJECT_ROOT);
export const CLASSIFICATION_FILE = new URL('data/classified/question-classification.json', PROJECT_ROOT);
export const AI_TRAINER_CLASSIFICATION_FILE = new URL('data/classified/ai-trainer-question-classification.json', PROJECT_ROOT);
export const SCHEMA_FILE = new URL('../db/schema.sql', import.meta.url);

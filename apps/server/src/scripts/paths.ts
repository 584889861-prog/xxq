import { PROJECT_ROOT } from '../core/project-files.js';

export { PROJECT_ROOT };
export const RAW_BANK_FILE = new URL('data/raw/xiaoqiqiao_1337_questions_with_images.json', PROJECT_ROOT);
export const CLASSIFICATION_FILE = new URL('data/classified/question-classification.json', PROJECT_ROOT);
export const SCHEMA_FILE = new URL('../db/schema.sql', import.meta.url);

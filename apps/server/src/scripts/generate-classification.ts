import { buildHeuristicClassification, validateClassificationCoverage } from '../core/classification.js';
import { writeProjectTextFile } from '../core/project-files.js';
import { loadQuestionBankFromFile } from '../core/question-bank.js';
import { CLASSIFICATION_FILE, RAW_BANK_FILE } from './paths.js';

const questionBank = loadQuestionBankFromFile(RAW_BANK_FILE);
const classification = buildHeuristicClassification(questionBank.questions);
validateClassificationCoverage(questionBank.questions, classification);

writeProjectTextFile(CLASSIFICATION_FILE, `${JSON.stringify(classification, null, 2)}\n`);

console.log(`classification generated: ${classification.length} questions -> ${CLASSIFICATION_FILE.pathname}`);

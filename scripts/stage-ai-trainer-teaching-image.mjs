import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { stageAiTrainerTeachingImage } from './ai-trainer-content/stage-image.mjs';

const DEFAULT_PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url));
const SAFE_ERROR_MESSAGES = Object.freeze({
  INVALID_ARGUMENT: 'Command arguments are invalid.',
  INVALID_QUESTION_NUMBER: 'Question number must be from 1 through 500.',
  INVALID_PROJECT_ROOT: 'Project root is invalid or unavailable.',
  INVALID_SOURCE_IMAGE: 'Source image is invalid or unavailable.',
  SOURCE_IMAGE_TOO_LARGE: 'Source image exceeds the allowed byte limit.',
  INVALID_PROMPT_FILE: 'Prompt file is invalid or unavailable.',
  PROMPT_FILE_TOO_LARGE: 'Prompt file exceeds the allowed byte limit.',
  UNSAFE_OUTPUT_PATH: 'Output path failed the repository safety check.',
  IMAGE_STAGE_LOCKED: 'Another publisher is staging this question.',
  IMAGE_STAGE_LOCK_FAILED: 'Question staging lock is unavailable.',
  IMAGE_STAGE_LOCK_COMPROMISED: 'Question staging lock heartbeat was compromised.',
  IMAGE_STAGE_LOCK_RELEASE_FAILED: 'Question staging lock could not be released.',
  FORMAL_ASSET_EXISTS: 'Formal teaching assets already exist.',
  FORMAL_ASSET_ROLLBACK_FAILED: 'Teaching asset rollback was incomplete.',
  IMAGE_CONVERSION_FAILED: 'Source image conversion failed.',
});
const SAFE_ERROR_CODE_PATTERN = /^[A-Z][A-Z0-9_]{2,80}$/u;

export function formatSafeCliError(error) {
  const errorCode = typeof error?.code === 'string' && SAFE_ERROR_CODE_PATTERN.test(error.code)
    ? error.code
    : 'AI_TRAINER_IMAGE_STAGE_FAILED';
  const safeErrorMessage = SAFE_ERROR_MESSAGES[errorCode] ?? 'Image staging failed.';
  return `${errorCode}: ${safeErrorMessage}`;
}

function createArgumentError(message) {
  const error = new Error(message);
  error.code = 'INVALID_ARGUMENT';
  return error;
}

function parseQuestionNumber(argumentValue) {
  if (!/^[0-9]+$/u.test(argumentValue ?? '')) {
    throw createArgumentError('--question-number requires an integer');
  }
  return Number(argumentValue);
}

function parseCommandArguments(commandArguments) {
  const options = {};
  for (let argumentIndex = 0; argumentIndex < commandArguments.length; argumentIndex += 1) {
    const argument = commandArguments[argumentIndex];
    if (argument === '--replace') {
      options.replace = true;
      continue;
    }
    if (argument === '--question-number') {
      options.questionNumber = parseQuestionNumber(commandArguments[argumentIndex + 1]);
      argumentIndex += 1;
      continue;
    }
    if (argument === '--source-image' || argument === '--prompt-file') {
      const optionName = argument === '--source-image' ? 'sourceImagePath' : 'promptFilePath';
      const argumentValue = commandArguments[argumentIndex + 1];
      if (!argumentValue || argumentValue.startsWith('--')) {
        throw createArgumentError(`${argument} requires a file path`);
      }
      options[optionName] = path.resolve(argumentValue);
      argumentIndex += 1;
      continue;
    }
    throw createArgumentError(`Unknown argument: ${argument}`);
  }
  for (const requiredOption of ['questionNumber', 'sourceImagePath', 'promptFilePath']) {
    if (options[requiredOption] === undefined) {
      throw createArgumentError(`Missing required option: ${requiredOption}`);
    }
  }
  return options;
}

async function runCli() {
  const options = parseCommandArguments(process.argv.slice(2));
  const result = await stageAiTrainerTeachingImage({
    projectRoot: DEFAULT_PROJECT_ROOT,
    ...options,
  });
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    process.stderr.write(`${formatSafeCliError(error)}\n`);
    process.exitCode = 1;
  });
}

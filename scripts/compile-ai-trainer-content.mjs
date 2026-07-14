import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  compileAiTrainerContent,
  OUTPUT_PATHS,
} from './ai-trainer-content/compile.mjs';

const DEFAULT_PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url));
const TOTAL_QUESTION_COUNT = 500;
const RAW_BANK_RELATIVE_PATH = 'data/raw/ai_trainer_preliminary_500_questions.json';
const CLASSIFICATION_RELATIVE_PATH = 'data/classified/ai-trainer-question-classification.json';
const PILOT_RELATIVE_PATH = 'data/ai-trainer-content/pilot-question-numbers.json';
const SOURCE_CATALOG_RELATIVE_PATH = 'data/ai-trainer-content/source-catalog.json';
const FORMAL_CONTENT_ROOT = 'data/ai-trainer-content/questions';
const VALID_SCOPES = new Set(['pilot', 'available', 'full']);
const QUESTION_DIRECTORY_PATTERN = /^q(?<questionNumber>[0-9]{3})$/u;
const OUTPUT_RELATIVE_PATHS = Object.freeze(
  Object.values(OUTPUT_PATHS).sort((leftPath, rightPath) => leftPath.localeCompare(rightPath)),
);

function createCompilerError(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details);
  return error;
}

function formatQuestionDirectory(questionNumber) {
  return `q${String(questionNumber).padStart(3, '0')}`;
}

function formatQuestionNumberList(questionNumbers) {
  return questionNumbers.map((questionNumber) => formatQuestionDirectory(questionNumber)).join(', ');
}

async function inspectRegularFile(filePath, { allowMissing = false } = {}) {
  try {
    const fileStats = await lstat(filePath);
    if (!fileStats.isFile() || fileStats.isSymbolicLink()) {
      throw createCompilerError(
        'UNSAFE_COMPILER_FILE',
        `Compiler input/output must be a regular file: ${filePath}`,
      );
    }
    return true;
  } catch (error) {
    if (allowMissing && error?.code === 'ENOENT') return false;
    throw error;
  }
}

async function readJsonFile(projectRoot, relativePath, errorCode) {
  const filePath = path.join(projectRoot, ...relativePath.split('/'));
  try {
    await inspectRegularFile(filePath);
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    if (error?.code === 'UNSAFE_COMPILER_FILE') throw error;
    throw createCompilerError(errorCode, `Missing or invalid JSON: ${relativePath}`, {
      cause: error,
    });
  }
}

function normalizeExpectedQuestionNumbers(questionNumbers, scope) {
  if (!Array.isArray(questionNumbers)
    || questionNumbers.length === 0
    || questionNumbers.some((questionNumber) => (
      !Number.isInteger(questionNumber)
        || questionNumber < 1
        || questionNumber > TOTAL_QUESTION_COUNT
    ))) {
    throw createCompilerError(
      'INVALID_COMPILER_SCOPE',
      `${scope} scope contains invalid question numbers.`,
    );
  }
  return [...new Set(questionNumbers)].sort((leftNumber, rightNumber) => leftNumber - rightNumber);
}

async function resolveExpectedQuestionNumbers(projectRoot, scope) {
  if (!VALID_SCOPES.has(scope)) {
    throw createCompilerError('INVALID_COMPILER_SCOPE', 'Scope must be pilot, available, or full.');
  }
  if (scope === 'full') {
    return Array.from({ length: TOTAL_QUESTION_COUNT }, (_, questionIndex) => questionIndex + 1);
  }
  if (scope === 'available') {
    const formalContentRootPath = path.join(projectRoot, ...FORMAL_CONTENT_ROOT.split('/'));
    let questionDirectoryEntries;
    try {
      questionDirectoryEntries = await readdir(formalContentRootPath, { withFileTypes: true });
    } catch (error) {
      throw createCompilerError(
        'MISSING_CONTENT_DOCUMENTS',
        'No finalized AI trainer content documents are available.',
        { cause: error, missingQuestionNumbers: [] },
      );
    }
    const availableQuestionNumbers = [];
    for (const directoryEntry of questionDirectoryEntries) {
      const questionDirectoryMatch = QUESTION_DIRECTORY_PATTERN.exec(directoryEntry.name);
      if (!questionDirectoryMatch || !directoryEntry.isDirectory() || directoryEntry.isSymbolicLink()) {
        continue;
      }
      const questionNumber = Number(questionDirectoryMatch.groups?.questionNumber);
      if (questionNumber < 1 || questionNumber > TOTAL_QUESTION_COUNT) continue;
      const contentFilePath = path.join(formalContentRootPath, directoryEntry.name, 'content.json');
      if (await inspectRegularFile(contentFilePath, { allowMissing: true })) {
        availableQuestionNumbers.push(questionNumber);
      }
    }
    if (availableQuestionNumbers.length === 0) {
      throw createCompilerError(
        'MISSING_CONTENT_DOCUMENTS',
        'No finalized AI trainer content documents are available.',
        { missingQuestionNumbers: [] },
      );
    }
    return normalizeExpectedQuestionNumbers(availableQuestionNumbers, scope);
  }
  const pilotDocument = await readJsonFile(
    projectRoot,
    PILOT_RELATIVE_PATH,
    'INVALID_PILOT_QUESTION_NUMBERS',
  );
  return normalizeExpectedQuestionNumbers(pilotDocument?.questionNumbers, scope);
}

async function loadFormalContentDocuments(projectRoot, expectedQuestionNumbers) {
  const contentDocuments = [];
  const missingQuestionNumbers = [];
  for (const questionNumber of expectedQuestionNumbers) {
    const questionDirectory = formatQuestionDirectory(questionNumber);
    const relativePath = `${FORMAL_CONTENT_ROOT}/${questionDirectory}/content.json`;
    const filePath = path.join(projectRoot, ...relativePath.split('/'));
    const exists = await inspectRegularFile(filePath, { allowMissing: true });
    if (!exists) {
      missingQuestionNumbers.push(questionNumber);
      continue;
    }
    try {
      contentDocuments.push(JSON.parse(await readFile(filePath, 'utf8')));
    } catch (error) {
      throw createCompilerError(
        'INVALID_FORMAL_CONTENT_DOCUMENT',
        `Invalid formal content document: ${relativePath}`,
        { cause: error, questionNumber },
      );
    }
  }
  if (missingQuestionNumbers.length > 0) {
    throw createCompilerError(
      'MISSING_CONTENT_DOCUMENTS',
      `Missing formal content.json documents: ${formatQuestionNumberList(missingQuestionNumbers)}. Legacy review files are not accepted.`,
      { missingQuestionNumbers },
    );
  }
  return contentDocuments;
}

async function assertSafeProjectRoot(projectRoot) {
  const projectRootStats = await lstat(projectRoot);
  if (!projectRootStats.isDirectory() || projectRootStats.isSymbolicLink()) {
    throw createCompilerError('UNSAFE_PROJECT_ROOT', 'Project root must be a regular directory.');
  }
}

async function ensureSafeDirectoryChain(projectRoot, relativeDirectoryPath) {
  let currentDirectoryPath = projectRoot;
  const directorySegments = relativeDirectoryPath.split('/').filter(Boolean);
  for (const directorySegment of directorySegments) {
    currentDirectoryPath = path.join(currentDirectoryPath, directorySegment);
    try {
      const directoryStats = await lstat(currentDirectoryPath);
      if (!directoryStats.isDirectory() || directoryStats.isSymbolicLink()) {
        throw createCompilerError(
          'UNSAFE_COMPILER_DIRECTORY',
          `Compiler output directory must be a regular directory: ${currentDirectoryPath}`,
        );
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      await mkdir(currentDirectoryPath);
    }
  }
}

function assertCompleteOutputSet(serializedFiles) {
  const actualRelativePaths = Object.keys(serializedFiles).sort((leftPath, rightPath) => (
    leftPath.localeCompare(rightPath)
  ));
  if (actualRelativePaths.length !== OUTPUT_RELATIVE_PATHS.length
    || actualRelativePaths.some((relativePath, pathIndex) => (
      relativePath !== OUTPUT_RELATIVE_PATHS[pathIndex]
    ))) {
    throw createCompilerError(
      'INVALID_COMPILED_OUTPUT_SET',
      'Compiler produced an incomplete or unexpected output set.',
    );
  }
}

export async function writeCompiledArtifactsTransaction({
  projectRoot,
  serializedFiles,
  afterReplace,
}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  await assertSafeProjectRoot(resolvedProjectRoot);
  assertCompleteOutputSet(serializedFiles);
  for (const relativePath of OUTPUT_RELATIVE_PATHS) {
    const targetPath = path.join(resolvedProjectRoot, ...relativePath.split('/'));
    await inspectRegularFile(targetPath, { allowMissing: true });
  }

  const transactionRoot = await mkdtemp(path.join(resolvedProjectRoot, '.ai-trainer-compile-'));
  const stagedRoot = path.join(transactionRoot, 'staged');
  const backupRoot = path.join(transactionRoot, 'backup');
  const replacementRecords = [];
  try {
    for (const relativePath of OUTPUT_RELATIVE_PATHS) {
      const stagedPath = path.join(stagedRoot, ...relativePath.split('/'));
      await mkdir(path.dirname(stagedPath), { recursive: true });
      await writeFile(stagedPath, serializedFiles[relativePath], { encoding: 'utf8', flag: 'wx' });
    }

    for (const [outputIndex, relativePath] of OUTPUT_RELATIVE_PATHS.entries()) {
      const targetPath = path.join(resolvedProjectRoot, ...relativePath.split('/'));
      const stagedPath = path.join(stagedRoot, ...relativePath.split('/'));
      const backupPath = path.join(backupRoot, ...relativePath.split('/'));
      await ensureSafeDirectoryChain(
        resolvedProjectRoot,
        path.posix.dirname(relativePath) === '.' ? '' : path.posix.dirname(relativePath),
      );
      const targetExists = await inspectRegularFile(targetPath, { allowMissing: true });
      const replacementRecord = {
        targetPath,
        backupPath,
        targetExisted: targetExists,
        backupCreated: false,
        targetReplaced: false,
      };
      replacementRecords.push(replacementRecord);
      if (targetExists) {
        await mkdir(path.dirname(backupPath), { recursive: true });
        await rename(targetPath, backupPath);
        replacementRecord.backupCreated = true;
      }
      await rename(stagedPath, targetPath);
      replacementRecord.targetReplaced = true;
      if (afterReplace) await afterReplace({ relativePath, outputIndex });
    }
  } catch (error) {
    const rollbackErrors = [];
    for (const replacementRecord of replacementRecords.reverse()) {
      try {
        if (replacementRecord.targetReplaced) {
          await rm(replacementRecord.targetPath, { force: true });
        }
        if (replacementRecord.backupCreated) {
          await rename(replacementRecord.backupPath, replacementRecord.targetPath);
        }
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
    }
    if (rollbackErrors.length > 0) {
      throw createCompilerError(
        'COMPILED_ARTIFACT_ROLLBACK_FAILED',
        'Compiled artifact transaction failed and rollback was incomplete.',
        { cause: error, rollbackErrors },
      );
    }
    throw createCompilerError(
      'COMPILED_ARTIFACT_WRITE_FAILED',
      'Compiled artifact transaction failed; original files were restored.',
      { cause: error },
    );
  } finally {
    await rm(transactionRoot, { recursive: true, force: true });
  }
}

async function checkCompiledArtifacts(projectRoot, serializedFiles) {
  assertCompleteOutputSet(serializedFiles);
  const driftedRelativePaths = [];
  for (const relativePath of OUTPUT_RELATIVE_PATHS) {
    const outputPath = path.join(projectRoot, ...relativePath.split('/'));
    const outputExists = await inspectRegularFile(outputPath, { allowMissing: true });
    if (!outputExists || await readFile(outputPath, 'utf8') !== serializedFiles[relativePath]) {
      driftedRelativePaths.push(relativePath);
    }
  }
  if (driftedRelativePaths.length > 0) {
    throw createCompilerError(
      'COMPILED_ARTIFACT_DRIFT',
      `Compiled artifacts differ: ${driftedRelativePaths.join(', ')}`,
      { driftedRelativePaths },
    );
  }
}

export async function runCompileAiTrainerContent({
  projectRoot = DEFAULT_PROJECT_ROOT,
  scope = 'full',
  check = false,
  afterReplace,
} = {}) {
  const resolvedProjectRoot = path.resolve(projectRoot);
  await assertSafeProjectRoot(resolvedProjectRoot);
  const expectedQuestionNumbers = await resolveExpectedQuestionNumbers(resolvedProjectRoot, scope);

  // Completeness is checked before reading or touching any generated output.
  const contentDocuments = await loadFormalContentDocuments(
    resolvedProjectRoot,
    expectedQuestionNumbers,
  );
  const [rawQuestionBank, classificationItems, sourceCatalog] = await Promise.all([
    readJsonFile(resolvedProjectRoot, RAW_BANK_RELATIVE_PATH, 'INVALID_RAW_QUESTION_BANK'),
    readJsonFile(resolvedProjectRoot, CLASSIFICATION_RELATIVE_PATH, 'INVALID_CLASSIFICATION_INDEX'),
    readJsonFile(resolvedProjectRoot, SOURCE_CATALOG_RELATIVE_PATH, 'INVALID_SOURCE_CATALOG'),
  ]);
  const compiledArtifacts = compileAiTrainerContent({
    projectRoot: resolvedProjectRoot,
    rawQuestionBank,
    classificationItems,
    contentDocuments,
    expectedQuestionNumbers,
    sourceCatalog,
  });
  if (check) {
    await checkCompiledArtifacts(resolvedProjectRoot, compiledArtifacts.serializedFiles);
  } else {
    await writeCompiledArtifactsTransaction({
      projectRoot: resolvedProjectRoot,
      serializedFiles: compiledArtifacts.serializedFiles,
      afterReplace,
    });
  }
  return {
    scope,
    checked: check,
    questionCount: expectedQuestionNumbers.length,
    counts: compiledArtifacts.manifest.counts,
    contentAggregateHash: compiledArtifacts.manifest.contentAggregateHash,
  };
}

function parseCommandArguments(commandArguments) {
  let scope = 'full';
  let check = false;
  for (let argumentIndex = 0; argumentIndex < commandArguments.length; argumentIndex += 1) {
    const argument = commandArguments[argumentIndex];
    if (argument === '--check') {
      check = true;
      continue;
    }
    if (argument === '--scope') {
      scope = commandArguments[argumentIndex + 1];
      argumentIndex += 1;
      if (!VALID_SCOPES.has(scope)) {
        throw createCompilerError('INVALID_ARGUMENT', '--scope must be pilot, available, or full.');
      }
      continue;
    }
    throw createCompilerError('INVALID_ARGUMENT', `Unknown argument: ${argument}`);
  }
  return { scope, check };
}

async function runCli() {
  const options = parseCommandArguments(process.argv.slice(2));
  const result = await runCompileAiTrainerContent(options);
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    process.stderr.write(`${error?.code ?? 'AI_TRAINER_COMPILE_FAILED'}: ${error?.message ?? 'Compile failed.'}\n`);
    process.exitCode = 1;
  });
}

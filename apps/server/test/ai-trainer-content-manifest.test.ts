import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertAiTrainerCompiledArtifactsCurrent } from '../src/core/ai-trainer-content-manifest.js';
import { runQuestionBankImport } from '../src/scripts/import-question-bank.js';
import { runAiTrainerQuestionBankSync } from '../src/scripts/sync-ai-trainer-question-bank.js';

const EXPECTED_EXAM_ID = 2026070501;
const EXPECTED_QUESTION_COUNT = 500;
const RAW_RELATIVE_PATH = 'data/raw/ai_trainer_preliminary_500_questions.json';
const CLASSIFICATION_RELATIVE_PATH = 'data/classified/ai-trainer-question-classification.json';
const STRUCTURED_RELATIVE_PATH = 'data/compiled/ai-trainer-structured-explanations.json';
const MANIFEST_RELATIVE_PATH = 'data/ai-trainer-content/reports/compiled-manifest.json';
const IMAGE_ROOT_RELATIVE_PATH = 'data/raw/images';
const MANIFEST_FILE_PATHS = [
  RAW_RELATIVE_PATH,
  CLASSIFICATION_RELATIVE_PATH,
  STRUCTURED_RELATIVE_PATH,
  'data/ai-trainer-content/reports/content-validation.json',
  'data/ai-trainer-content/reports/answer-corrections.json',
  'data/ai-trainer-content/reports/ambiguous-questions.json',
  'data/ai-trainer-content/reports/ambiguous-questions.md',
  'docs/ai-trainer-answer-corrections.md',
] as const;
const HASH_PATTERN = /^sha256:[a-f0-9]{64}$/u;

type ManifestFileEntry = {
  relativePath: string;
  sha256: string;
  byteLength: number;
};

type TeachingImageEntry = {
  questionNumber: number;
  relativePath: string;
  publicPath: string;
  sha256: string;
  byteLength: number;
};

type ManifestFixture = {
  projectRootPath: string;
  manifestPath: string;
  rawBankPath: string;
  classificationPath: string;
  structuredExplanationPath: string;
  imageRootPath: string;
  manifest: {
    schemaVersion: number;
    examId: number;
    counts: Record<string, number>;
    contentAggregateHash: string;
    files: ManifestFileEntry[];
    teachingImages: TeachingImageEntry[];
  };
  writeManifest: () => void;
  refreshFileEntry: (relativePath: string) => void;
};

const temporaryRoots: string[] = [];

afterEach(() => {
  for (const temporaryRoot of temporaryRoots.splice(0)) {
    rmSync(temporaryRoot, { recursive: true, force: true });
  }
});

function sha256(value: string | Buffer): string {
  return `sha256:${createHash('sha256').update(value).digest('hex')}`;
}

function serializeJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function createImageBytes(questionNumber: number): Buffer {
  const uniquePayload = Buffer.from(`AI-TRAINER-${String(questionNumber).padStart(3, '0')}`);
  const riffSize = Buffer.alloc(4);
  riffSize.writeUInt32LE(uniquePayload.length + 4);
  return Buffer.concat([Buffer.from('RIFF'), riffSize, Buffer.from('WEBP'), uniquePayload]);
}

function createFixture(): ManifestFixture {
  const projectRootPath = mkdtempSync(path.join(os.tmpdir(), 'ai-trainer-manifest-'));
  temporaryRoots.push(projectRootPath);
  const resolveRelativePath = (relativePath: string) => (
    path.join(projectRootPath, ...relativePath.split('/'))
  );
  const rawBankPath = resolveRelativePath(RAW_RELATIVE_PATH);
  const classificationPath = resolveRelativePath(CLASSIFICATION_RELATIVE_PATH);
  const structuredExplanationPath = resolveRelativePath(STRUCTURED_RELATIVE_PATH);
  const manifestPath = resolveRelativePath(MANIFEST_RELATIVE_PATH);
  const imageRootPath = resolveRelativePath(IMAGE_ROOT_RELATIVE_PATH);
  for (const directoryPath of [
    path.dirname(rawBankPath),
    path.dirname(classificationPath),
    path.dirname(structuredExplanationPath),
    path.dirname(manifestPath),
    imageRootPath,
  ]) {
    mkdirSync(directoryPath, { recursive: true });
  }

  const questionNumbers = Array.from(
    { length: EXPECTED_QUESTION_COUNT },
    (_, questionIndex) => questionIndex + 1,
  );
  const rawBank = {
    meta: { examId: EXPECTED_EXAM_ID, total: EXPECTED_QUESTION_COUNT },
    questions: questionNumbers.map((questionNumber) => ({ questionNumber })),
  };
  const classifications = questionNumbers.map((questionNumber) => ({ questionNumber }));
  const structuredQuestions = questionNumbers.map((questionNumber) => ({
    questionNumber,
    contentHash: sha256(`content-${questionNumber}`),
  }));
  const contentAggregateHash = sha256(JSON.stringify(structuredQuestions.map((item) => ({
    contentHash: item.contentHash,
    questionNumber: item.questionNumber,
  }))));
  const structuredIndex = {
    schemaVersion: 1,
    examId: EXPECTED_EXAM_ID,
    questionCount: EXPECTED_QUESTION_COUNT,
    contentAggregateHash,
    questions: structuredQuestions,
  };
  writeFileSync(rawBankPath, serializeJson(rawBank));
  writeFileSync(classificationPath, serializeJson(classifications));
  writeFileSync(structuredExplanationPath, serializeJson(structuredIndex));

  const teachingImages = questionNumbers.map((questionNumber) => {
    const fileName = `ai-trainer-q${String(questionNumber).padStart(3, '0')}-teaching.webp`;
    const imageBytes = createImageBytes(questionNumber);
    writeFileSync(path.join(imageRootPath, fileName), imageBytes);
    return {
      questionNumber,
      relativePath: `${IMAGE_ROOT_RELATIVE_PATH}/${fileName}`,
      publicPath: `/question-images/${fileName}`,
      sha256: sha256(imageBytes),
      byteLength: imageBytes.byteLength,
    };
  });
  const createFileEntry = (relativePath: string): ManifestFileEntry => {
    if ([RAW_RELATIVE_PATH, CLASSIFICATION_RELATIVE_PATH, STRUCTURED_RELATIVE_PATH]
      .includes(relativePath as typeof RAW_RELATIVE_PATH)) {
      const fileBytes = readFileSync(resolveRelativePath(relativePath));
      return { relativePath, sha256: sha256(fileBytes), byteLength: fileBytes.byteLength };
    }
    return { relativePath, sha256: sha256(relativePath), byteLength: 0 };
  };
  const manifest = {
    schemaVersion: 1,
    examId: EXPECTED_EXAM_ID,
    counts: {
      sourceQuestionCount: EXPECTED_QUESTION_COUNT,
      compiledQuestionCount: EXPECTED_QUESTION_COUNT,
      confirmedCount: EXPECTED_QUESTION_COUNT,
      correctedCount: 0,
      ambiguousCount: 0,
      gradingEligibleCount: EXPECTED_QUESTION_COUNT,
      teachingImageCount: EXPECTED_QUESTION_COUNT,
    },
    contentAggregateHash,
    files: MANIFEST_FILE_PATHS.map(createFileEntry),
    teachingImages,
  };
  const writeManifest = () => writeFileSync(manifestPath, serializeJson(manifest));
  const refreshFileEntry = (relativePath: string) => {
    const entryIndex = manifest.files.findIndex((entry) => entry.relativePath === relativePath);
    expect(entryIndex).toBeGreaterThanOrEqual(0);
    manifest.files[entryIndex] = createFileEntry(relativePath);
  };
  writeManifest();
  return {
    projectRootPath,
    manifestPath,
    rawBankPath,
    classificationPath,
    structuredExplanationPath,
    imageRootPath,
    manifest,
    writeManifest,
    refreshFileEntry,
  };
}

function assertFixture(fixture: ManifestFixture) {
  return assertAiTrainerCompiledArtifactsCurrent(fixture);
}

function reduceFixtureToReviewedQuestions(
  fixture: ManifestFixture,
  reviewedQuestionNumbers: number[],
): void {
  const reviewedQuestionNumberSet = new Set(reviewedQuestionNumbers);
  const structuredIndex = JSON.parse(readFileSync(fixture.structuredExplanationPath, 'utf8')) as {
    questionCount: number;
    contentAggregateHash: string;
    questions: Array<{ questionNumber: number; contentHash: string }>;
  };
  structuredIndex.questions = structuredIndex.questions.filter((question) => (
    reviewedQuestionNumberSet.has(question.questionNumber)
  ));
  structuredIndex.questionCount = structuredIndex.questions.length;
  structuredIndex.contentAggregateHash = sha256(JSON.stringify(structuredIndex.questions.map((item) => ({
    contentHash: item.contentHash,
    questionNumber: item.questionNumber,
  }))));
  writeFileSync(fixture.structuredExplanationPath, serializeJson(structuredIndex));
  fixture.refreshFileEntry(STRUCTURED_RELATIVE_PATH);
  fixture.manifest.contentAggregateHash = structuredIndex.contentAggregateHash;
  fixture.manifest.teachingImages = fixture.manifest.teachingImages.filter((image) => (
    reviewedQuestionNumberSet.has(image.questionNumber)
  ));
  fixture.manifest.counts.compiledQuestionCount = reviewedQuestionNumbers.length;
  fixture.manifest.counts.confirmedCount = reviewedQuestionNumbers.length;
  fixture.manifest.counts.gradingEligibleCount = reviewedQuestionNumbers.length;
  fixture.manifest.counts.teachingImageCount = reviewedQuestionNumbers.length;
  fixture.writeManifest();
}

describe('AI trainer compiled content manifest gate', () => {
  it('accepts a current 500-question compiled package', () => {
    const fixture = createFixture();

    const verifiedSnapshot = assertFixture(fixture);
    expect(verifiedSnapshot.rawBank.sha256).toBe(fixture.manifest.files[0]!.sha256);
    expect(verifiedSnapshot.rawBank.bytes).toEqual(readFileSync(fixture.rawBankPath));
    expect(verifiedSnapshot.rawBank.value).toMatchObject({
      meta: { examId: EXPECTED_EXAM_ID, total: EXPECTED_QUESTION_COUNT },
    });
    expect(verifiedSnapshot.classification.value).toHaveLength(EXPECTED_QUESTION_COUNT);
    expect(Object.isFrozen(verifiedSnapshot)).toBe(true);
  });

  it('accepts an audited subset while retaining complete raw and classification coverage', () => {
    const fixture = createFixture();
    reduceFixtureToReviewedQuestions(fixture, [1, 14, 15, 237]);

    const verifiedSnapshot = assertFixture(fixture);

    expect(verifiedSnapshot.rawBank.value.questions).toHaveLength(EXPECTED_QUESTION_COUNT);
    expect(verifiedSnapshot.classification.value).toHaveLength(EXPECTED_QUESTION_COUNT);
    expect(verifiedSnapshot.structuredIndex.value).toMatchObject({
      questionCount: 4,
      questions: [
        { questionNumber: 1 },
        { questionNumber: 14 },
        { questionNumber: 15 },
        { questionNumber: 237 },
      ],
    });
  });

  it('does not load dotenv through either runner import or failed gate', () => {
    const probeRootPath = mkdtempSync(path.join(os.tmpdir(), 'ai-trainer-static-import-'));
    temporaryRoots.push(probeRootPath);
    const environmentMarkerName = 'AI_TRAINER_STATIC_IMPORT_MARKER';
    writeFileSync(path.join(probeRootPath, '.env'), `${environmentMarkerName}=loaded-from-dotenv\n`);
    const projectRootPath = fileURLToPath(new URL('../../../', import.meta.url));
    const tsxCliPath = path.join(projectRootPath, 'node_modules', 'tsx', 'dist', 'cli.mjs');
    const syncModuleUrl = pathToFileURL(path.join(
      projectRootPath,
      'apps',
      'server',
      'src',
      'scripts',
      'sync-ai-trainer-question-bank.ts',
    )).href;
    const importModuleUrl = pathToFileURL(path.join(
      projectRootPath,
      'apps',
      'server',
      'src',
      'scripts',
      'import-question-bank.ts',
    )).href;
    const childEnvironment = { ...process.env };
    delete childEnvironment[environmentMarkerName];
    const probeScript = `Promise.all([import(${JSON.stringify(syncModuleUrl)}),import(${JSON.stringify(importModuleUrl)})]).then(async ([syncModule,importModule])=>{const gate=()=>{throw new Error('blocked')};for(const runner of [syncModule.runAiTrainerQuestionBankSync,importModule.runQuestionBankImport]){try{await runner({assertArtifactsCurrent:gate})}catch{}}console.log(process.env.${environmentMarkerName} ?? 'UNSET')})`;

    const probeResult = spawnSync(process.execPath, [tsxCliPath, '--eval', probeScript], {
      cwd: probeRootPath,
      encoding: 'utf8',
      env: childEnvironment,
    });
    expect(probeResult.status, probeResult.stderr).toBe(0);
    expect(probeResult.stdout.trim()).toBe('UNSET');
  });

  it.each([
    ['raw bank', (fixture: ManifestFixture) => appendFileSync(fixture.rawBankPath, 'stale')],
    ['classification', (fixture: ManifestFixture) => appendFileSync(fixture.classificationPath, 'stale')],
    ['structured index', (fixture: ManifestFixture) => appendFileSync(fixture.structuredExplanationPath, 'stale')],
  ])('rejects a stale %s file hash', (fileCategory, mutate) => {
    const fixture = createFixture();
    mutate(fixture);

    expect(() => assertFixture(fixture)).toThrow(new RegExp(`${fileCategory} hash mismatch`, 'iu'));
  });

  it('rejects a stale content aggregate after the index file hash is refreshed', () => {
    const fixture = createFixture();
    const structuredIndex = JSON.parse(readFileSync(fixture.structuredExplanationPath, 'utf8')) as {
      questions: Array<{ questionNumber: number; contentHash: string }>;
      contentAggregateHash: string;
    };
    structuredIndex.questions[0]!.contentHash = sha256('updated-content');
    writeFileSync(fixture.structuredExplanationPath, serializeJson(structuredIndex));
    fixture.refreshFileEntry(STRUCTURED_RELATIVE_PATH);
    fixture.writeManifest();

    expect(() => assertFixture(fixture)).toThrow(/content aggregate hash mismatch/iu);
  });

  it('rejects stale teaching image bytes', () => {
    const fixture = createFixture();
    appendFileSync(path.join(fixture.imageRootPath, 'ai-trainer-q237-teaching.webp'), 'stale');

    expect(() => assertFixture(fixture)).toThrow(/teaching image hash mismatch.*q237/iu);
  });

  it('rejects missing and extra formal teaching images deterministically', () => {
    const missingFixture = createFixture();
    rmSync(path.join(missingFixture.imageRootPath, 'ai-trainer-q500-teaching.webp'));
    expect(() => assertFixture(missingFixture)).toThrow(/teaching image missing.*q500/iu);

    const extraFixture = createFixture();
    writeFileSync(
      path.join(extraFixture.imageRootPath, 'ai-trainer-q501-teaching.webp'),
      createImageBytes(501),
    );
    expect(() => assertFixture(extraFixture)).toThrow(/unexpected teaching image.*q501/iu);
  });

  it('rejects malformed identity, counts, and manifest path injection without leaking roots', () => {
    const fixture = createFixture();
    fixture.manifest.schemaVersion = 2;
    fixture.manifest.examId = 1;
    fixture.manifest.counts.compiledQuestionCount = 499;
    fixture.manifest.files[0]!.relativePath = '../../private.env';
    fixture.writeManifest();

    let thrownError: Error | undefined;
    try {
      assertFixture(fixture);
    } catch (error) {
      thrownError = error as Error;
    }
    expect(thrownError?.message).toMatch(/manifest/iu);
    expect(thrownError?.message).not.toContain(fixture.projectRootPath);
    expect(thrownError?.message).not.toContain('private.env');
  });

  it('rejects malformed manifest JSON without disclosing its absolute location', () => {
    const fixture = createFixture();
    writeFileSync(fixture.manifestPath, '{ malformed');

    let thrownError: Error | undefined;
    try {
      assertFixture(fixture);
    } catch (error) {
      thrownError = error as Error;
    }
    expect(thrownError?.message).toMatch(/manifest malformed/iu);
    expect(thrownError?.message).not.toContain(fixture.projectRootPath);
  });

  it.each([
    [RAW_RELATIVE_PATH, 'raw bank coverage'],
    [CLASSIFICATION_RELATIVE_PATH, 'classification coverage'],
    [STRUCTURED_RELATIVE_PATH, 'structured index coverage'],
  ])('rejects duplicate or missing question coverage in %s', (relativePath, expectedMessage) => {
    const fixture = createFixture();
    const targetPath = path.join(fixture.projectRootPath, ...relativePath.split('/'));
    const document = JSON.parse(readFileSync(targetPath, 'utf8')) as {
      questions?: Array<{ questionNumber: number }>;
    } | Array<{ questionNumber: number }>;
    const items = Array.isArray(document) ? document : document.questions!;
    items[items.length - 1]!.questionNumber = 499;
    writeFileSync(targetPath, serializeJson(document));
    fixture.refreshFileEntry(relativePath);
    fixture.writeManifest();

    expect(() => assertFixture(fixture)).toThrow(new RegExp(expectedMessage, 'iu'));
  });

  it('rejects a junction that redirects an expected directory outside the project root', () => {
    const fixture = createFixture();
    const rawDirectoryPath = path.dirname(fixture.rawBankPath);
    const externalRawDirectoryPath = mkdtempSync(path.join(os.tmpdir(), 'ai-trainer-outside-'));
    temporaryRoots.push(externalRawDirectoryPath);
    renameSync(rawDirectoryPath, path.join(externalRawDirectoryPath, 'raw'));
    symlinkSync(path.join(externalRawDirectoryPath, 'raw'), rawDirectoryPath, 'junction');

    let thrownError: Error | undefined;
    try {
      assertFixture(fixture);
    } catch (error) {
      thrownError = error as Error;
    }
    expect(thrownError?.message).toMatch(/unsafe artifact path/iu);
    expect(thrownError?.message).not.toContain(externalRawDirectoryPath);
    expect(thrownError?.message).not.toContain(fixture.projectRootPath);
  });

  it.each([
    ['AI-only sync', runAiTrainerQuestionBankSync],
    ['combined HCIP and AI import', runQuestionBankImport],
  ])('fails %s before reading credentials or creating a database pool', async (_name, runner) => {
    const fixture = createFixture();
    appendFileSync(fixture.rawBankPath, 'stale');
    const loadRuntimeConfig = vi.fn();
    const createPool = vi.fn();

    await expect(runner({
      artifactPaths: fixture,
      loadRuntimeConfig: loadRuntimeConfig as never,
      createPool: createPool as never,
    })).rejects.toThrow(/raw bank hash mismatch/iu);
    expect(loadRuntimeConfig).not.toHaveBeenCalled();
    expect(createPool).not.toHaveBeenCalled();
  });

  it.each([
    ['AI-only sync', runAiTrainerQuestionBankSync],
    ['combined HCIP and AI import', runQuestionBankImport],
  ])('consumes the verified %s snapshot after on-disk AI files are atomically replaced', async (_name, runner) => {
    const fixture = createFixture();
    const originalRawBankText = readFileSync(fixture.rawBankPath, 'utf8');
    const originalClassification = JSON.parse(readFileSync(fixture.classificationPath, 'utf8')) as unknown[];
    const replaceAtomically = (targetPath: string, nextContent: string) => {
      const replacementPath = `${targetPath}.replacement`;
      writeFileSync(replacementPath, nextContent);
      renameSync(replacementPath, targetPath);
    };
    const afterGate = vi.fn(() => {
      replaceAtomically(fixture.rawBankPath, serializeJson({ malicious: true }));
      replaceAtomically(fixture.classificationPath, serializeJson([{ questionNumber: 999 }]));
    });
    const parseAiQuestionBank = vi.fn((rawBankText: string, classificationItems: readonly unknown[]) => {
      expect(rawBankText).toBe(originalRawBankText);
      expect(classificationItems).toEqual(originalClassification);
      throw new Error('verified snapshot consumed');
    });
    const loadRuntimeConfig = vi.fn();
    const createPool = vi.fn();

    await expect(runner({
      artifactPaths: fixture,
      afterGate: afterGate as never,
      parseAiQuestionBank: parseAiQuestionBank as never,
      loadRuntimeConfig: loadRuntimeConfig as never,
      createPool: createPool as never,
    })).rejects.toThrow(/verified snapshot consumed/iu);
    expect(afterGate).toHaveBeenCalledOnce();
    expect(parseAiQuestionBank).toHaveBeenCalledOnce();
    expect(loadRuntimeConfig).not.toHaveBeenCalled();
    expect(createPool).not.toHaveBeenCalled();
  });

  it('uses only lowercase prefixed SHA-256 values in the fixture contract', () => {
    const fixture = createFixture();

    expect(fixture.manifest.contentAggregateHash).toMatch(HASH_PATTERN);
    expect(fixture.manifest.files.every((entry) => HASH_PATTERN.test(entry.sha256))).toBe(true);
    expect(fixture.manifest.teachingImages.every((entry) => HASH_PATTERN.test(entry.sha256))).toBe(true);
  });
});

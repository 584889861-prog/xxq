import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import path from 'node:path';

const EXPECTED_SCHEMA_VERSION = 1;
const EXPECTED_EXAM_ID = 2026070501;
const EXPECTED_QUESTION_COUNT = 500;
const SHA256_PATTERN = /^sha256:[a-f0-9]{64}$/u;
const QUESTION_IMAGE_PATTERN = /^ai-trainer-q([0-9]{3})-teaching\.webp$/u;
const CORE_ARTIFACTS = [
  ['raw bank', 'data/raw/ai_trainer_preliminary_500_questions.json'],
  ['classification', 'data/classified/ai-trainer-question-classification.json'],
  ['structured index', 'data/compiled/ai-trainer-structured-explanations.json'],
] as const;

type JsonRecord = Record<string, unknown>;
type VerifiedStructuredIndexDocument = JsonRecord & { questions: JsonRecord[] };

interface ManifestFileEntry {
  relativePath: string;
  sha256: string;
  byteLength: number;
}

interface TeachingImageEntry extends ManifestFileEntry {
  questionNumber: number;
  publicPath: string;
}

interface CompiledManifest {
  schemaVersion: number;
  examId: number;
  counts: Record<string, number>;
  contentAggregateHash: string;
  files: ManifestFileEntry[];
  teachingImages: TeachingImageEntry[];
}

export interface AiTrainerCompiledArtifactPaths {
  projectRootPath: string;
  manifestPath: string;
  rawBankPath: string;
  classificationPath: string;
  structuredExplanationPath: string;
  imageRootPath: string;
}

export interface VerifiedAiTrainerArtifact<T> {
  readonly bytes: Buffer;
  readonly text: string;
  readonly sha256: string;
  readonly byteLength: number;
  readonly value: T;
}

export interface VerifiedAiTrainerCompiledArtifacts {
  readonly rawBank: VerifiedAiTrainerArtifact<JsonRecord>;
  readonly classification: VerifiedAiTrainerArtifact<readonly JsonRecord[]>;
  readonly structuredIndex: VerifiedAiTrainerArtifact<JsonRecord>;
  readonly contentAggregateHash: string;
}

interface CoreArtifactRead {
  category: string;
  relativePath: string;
  bytes: Buffer;
  sha256: string;
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(message: string): never {
  throw new Error(message);
}

function sha256(value: Buffer | string): string {
  return `sha256:${createHash('sha256').update(value).digest('hex')}`;
}

function parseJsonFile(filePath: string, category: string): unknown {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8')) as unknown;
  } catch {
    return fail(`${category} malformed`);
  }
}

function parseJsonBytes(fileBytes: Buffer, category: string): unknown {
  try {
    return JSON.parse(fileBytes.toString('utf8')) as unknown;
  } catch {
    return fail(`${category} malformed`);
  }
}

function deepFreezeJson<T>(value: T): T {
  if ((Array.isArray(value) || isRecord(value)) && !Object.isFrozen(value)) {
    for (const nestedValue of Object.values(value)) deepFreezeJson(nestedValue);
    Object.freeze(value);
  }
  return value;
}

function assertSafeRelativePath(relativePath: unknown): asserts relativePath is string {
  if (typeof relativePath !== 'string'
    || relativePath.length === 0
    || relativePath.includes('\\')
    || path.posix.isAbsolute(relativePath)
    || path.win32.isAbsolute(relativePath)
    || relativePath.split('/').some((segment) => segment === '' || segment === '.' || segment === '..')) {
    fail('manifest contains an unsafe artifact path');
  }
}

function assertSafeArtifactPath(projectRootPath: string, artifactPath: string): void {
  const resolvedProjectRootPath = path.resolve(projectRootPath);
  const resolvedArtifactPath = path.resolve(artifactPath);
  const relativeArtifactPath = path.relative(resolvedProjectRootPath, resolvedArtifactPath);
  if (relativeArtifactPath === ''
    || relativeArtifactPath === '..'
    || relativeArtifactPath.startsWith(`..${path.sep}`)
    || path.isAbsolute(relativeArtifactPath)) {
    fail('unsafe artifact path');
  }
  let inspectedPath = resolvedProjectRootPath;
  try {
    for (const pathSegment of relativeArtifactPath.split(path.sep)) {
      inspectedPath = path.join(inspectedPath, pathSegment);
      const pathStatus = lstatSync(inspectedPath);
      if (pathStatus.isSymbolicLink()) fail('unsafe artifact path');
    }
    const canonicalProjectRootPath = realpathSync(resolvedProjectRootPath);
    const canonicalArtifactPath = realpathSync(resolvedArtifactPath);
    const canonicalRelativePath = path.relative(canonicalProjectRootPath, canonicalArtifactPath);
    if (canonicalRelativePath === '..'
      || canonicalRelativePath.startsWith(`..${path.sep}`)
      || path.isAbsolute(canonicalRelativePath)) {
      fail('unsafe artifact path');
    }
  } catch (error) {
    if (error instanceof Error && error.message === 'unsafe artifact path') throw error;
    fail('unsafe artifact path');
  }
}

function assertQuestionCoverage(items: unknown, category: string): asserts items is JsonRecord[] {
  if (!Array.isArray(items) || items.length !== EXPECTED_QUESTION_COUNT) {
    fail(`${category} coverage mismatch`);
  }
  const questionNumbers = items.map((item) => isRecord(item) ? item.questionNumber : null);
  const uniqueQuestionNumbers = new Set(questionNumbers);
  if (uniqueQuestionNumbers.size !== EXPECTED_QUESTION_COUNT
    || questionNumbers.some((questionNumber, questionIndex) => questionNumber !== questionIndex + 1)) {
    fail(`${category} coverage mismatch`);
  }
}

function assertReviewedQuestionCoverage(
  items: unknown,
  expectedCount: number,
  category: string,
): asserts items is JsonRecord[] {
  if (!Array.isArray(items) || items.length !== expectedCount) {
    fail(`${category} coverage mismatch`);
  }
  let previousQuestionNumber = 0;
  for (const item of items) {
    const questionNumber = isRecord(item) ? item.questionNumber : null;
    if (!Number.isInteger(questionNumber)
      || Number(questionNumber) < 1
      || Number(questionNumber) > EXPECTED_QUESTION_COUNT
      || Number(questionNumber) <= previousQuestionNumber) {
      fail(`${category} coverage mismatch`);
    }
    previousQuestionNumber = Number(questionNumber);
  }
}

function readManifest(manifestPath: string): CompiledManifest {
  const manifest = parseJsonFile(manifestPath, 'manifest');
  if (!isRecord(manifest)
    || manifest.schemaVersion !== EXPECTED_SCHEMA_VERSION
    || manifest.examId !== EXPECTED_EXAM_ID
    || !isRecord(manifest.counts)
    || !Array.isArray(manifest.files)
    || !Array.isArray(manifest.teachingImages)
    || typeof manifest.contentAggregateHash !== 'string') {
    fail('manifest identity or shape mismatch');
  }
  const counts = manifest.counts as Record<string, unknown>;
  const requiredCounts = [
    'sourceQuestionCount',
    'compiledQuestionCount',
    'confirmedCount',
    'correctedCount',
    'ambiguousCount',
    'gradingEligibleCount',
    'teachingImageCount',
  ];
  const compiledQuestionCount = Number(counts.compiledQuestionCount);
  if (requiredCounts.some((countName) => !Number.isInteger(counts[countName]) || Number(counts[countName]) < 0)
    || counts.sourceQuestionCount !== EXPECTED_QUESTION_COUNT
    || compiledQuestionCount < 1
    || compiledQuestionCount > EXPECTED_QUESTION_COUNT
    || counts.teachingImageCount !== compiledQuestionCount
    || Number(counts.confirmedCount) + Number(counts.correctedCount) + Number(counts.ambiguousCount) !== compiledQuestionCount
    || Number(counts.gradingEligibleCount) !== Number(counts.confirmedCount) + Number(counts.correctedCount)
    || !SHA256_PATTERN.test(manifest.contentAggregateHash)) {
    fail('manifest counts or hash mismatch');
  }
  return manifest as unknown as CompiledManifest;
}

function assertCoreFileHashes(
  manifest: CompiledManifest,
  artifactPaths: AiTrainerCompiledArtifactPaths,
): Map<string, CoreArtifactRead> {
  const actualPathByRelativePath = new Map<string, string>([
    [CORE_ARTIFACTS[0][1], artifactPaths.rawBankPath],
    [CORE_ARTIFACTS[1][1], artifactPaths.classificationPath],
    [CORE_ARTIFACTS[2][1], artifactPaths.structuredExplanationPath],
  ]);
  const manifestFilesByPath = new Map<string, ManifestFileEntry>();
  for (const manifestFile of manifest.files) {
    if (!isRecord(manifestFile)) fail('manifest file entry malformed');
    assertSafeRelativePath(manifestFile.relativePath);
    if (manifestFilesByPath.has(manifestFile.relativePath)
      || typeof manifestFile.sha256 !== 'string'
      || !SHA256_PATTERN.test(manifestFile.sha256)
      || !Number.isInteger(manifestFile.byteLength)
      || manifestFile.byteLength < 0) {
      fail('manifest file entry malformed');
    }
    manifestFilesByPath.set(manifestFile.relativePath, manifestFile as unknown as ManifestFileEntry);
  }
  const verifiedArtifactByRelativePath = new Map<string, CoreArtifactRead>();
  for (const [category, relativePath] of CORE_ARTIFACTS) {
    const manifestFile = manifestFilesByPath.get(relativePath);
    const actualPath = actualPathByRelativePath.get(relativePath);
    if (!manifestFile || !actualPath) fail(`manifest ${category} entry missing`);
    assertSafeArtifactPath(artifactPaths.projectRootPath, actualPath);
    const fileBytes = readFileSync(actualPath);
    const actualSha256 = sha256(fileBytes);
    if (manifestFile.sha256 !== actualSha256 || manifestFile.byteLength !== fileBytes.byteLength) {
      fail(`${category} hash mismatch`);
    }
    verifiedArtifactByRelativePath.set(relativePath, {
      category,
      relativePath,
      bytes: fileBytes,
      sha256: actualSha256,
    });
  }
  return verifiedArtifactByRelativePath;
}

function assertDocumentsAndAggregate(
  verifiedArtifactByRelativePath: Map<string, CoreArtifactRead>,
  manifest: CompiledManifest,
): {
  rawBank: JsonRecord;
  classificationItems: JsonRecord[];
  structuredIndex: VerifiedStructuredIndexDocument;
} {
  const rawBankArtifact = verifiedArtifactByRelativePath.get(CORE_ARTIFACTS[0][1]);
  const classificationArtifact = verifiedArtifactByRelativePath.get(CORE_ARTIFACTS[1][1]);
  const structuredIndexArtifact = verifiedArtifactByRelativePath.get(CORE_ARTIFACTS[2][1]);
  if (!rawBankArtifact || !classificationArtifact || !structuredIndexArtifact) {
    fail('manifest core artifact entry missing');
  }
  const rawBank = parseJsonBytes(rawBankArtifact.bytes, 'raw bank');
  if (!isRecord(rawBank) || !isRecord(rawBank.meta)
    || rawBank.meta.examId !== EXPECTED_EXAM_ID
    || rawBank.meta.total !== EXPECTED_QUESTION_COUNT) {
    fail('raw bank identity mismatch');
  }
  assertQuestionCoverage(rawBank.questions, 'raw bank');

  const classificationItems = parseJsonBytes(classificationArtifact.bytes, 'classification');
  assertQuestionCoverage(classificationItems, 'classification');

  const structuredIndex = parseJsonBytes(structuredIndexArtifact.bytes, 'structured index');
  const compiledQuestionCount = Number(manifest.counts.compiledQuestionCount);
  if (!isRecord(structuredIndex)
    || structuredIndex.schemaVersion !== EXPECTED_SCHEMA_VERSION
    || structuredIndex.examId !== EXPECTED_EXAM_ID
    || structuredIndex.questionCount !== compiledQuestionCount
    || structuredIndex.contentAggregateHash !== manifest.contentAggregateHash) {
    fail('structured index identity mismatch');
  }
  assertReviewedQuestionCoverage(
    structuredIndex.questions,
    compiledQuestionCount,
    'structured index',
  );
  const verifiedStructuredIndex = structuredIndex as VerifiedStructuredIndexDocument;
  const aggregateItems = verifiedStructuredIndex.questions.map((item) => ({
    contentHash: item.contentHash,
    questionNumber: item.questionNumber,
  }));
  if (aggregateItems.some((item) => !SHA256_PATTERN.test(String(item.contentHash)))
    || sha256(JSON.stringify(aggregateItems)) !== manifest.contentAggregateHash) {
    fail('content aggregate hash mismatch');
  }
  return { rawBank, classificationItems, structuredIndex: verifiedStructuredIndex };
}

function assertTeachingImages(
  artifactPaths: AiTrainerCompiledArtifactPaths,
  manifest: CompiledManifest,
  reviewedQuestionNumbers: readonly number[],
): void {
  assertSafeArtifactPath(artifactPaths.projectRootPath, artifactPaths.imageRootPath);
  if (manifest.teachingImages.length !== reviewedQuestionNumbers.length) {
    fail('teaching image coverage mismatch');
  }
  const reviewedQuestionNumberSet = new Set(reviewedQuestionNumbers);
  const manifestImagesByQuestionNumber = new Map<number, TeachingImageEntry>();
  for (const imageEntry of manifest.teachingImages) {
    if (!isRecord(imageEntry)
      || !Number.isInteger(imageEntry.questionNumber)
      || imageEntry.questionNumber < 1
      || imageEntry.questionNumber > EXPECTED_QUESTION_COUNT
      || !reviewedQuestionNumberSet.has(imageEntry.questionNumber as number)
      || manifestImagesByQuestionNumber.has(imageEntry.questionNumber)) {
      fail('teaching image coverage mismatch');
    }
    const questionLabel = `q${String(imageEntry.questionNumber).padStart(3, '0')}`;
    const expectedFileName = `ai-trainer-${questionLabel}-teaching.webp`;
    const expectedRelativePath = `data/raw/images/${expectedFileName}`;
    assertSafeRelativePath(imageEntry.relativePath);
    if (imageEntry.relativePath !== expectedRelativePath
      || imageEntry.publicPath !== `/question-images/${expectedFileName}`
      || typeof imageEntry.sha256 !== 'string'
      || !SHA256_PATTERN.test(imageEntry.sha256)
      || !Number.isInteger(imageEntry.byteLength)
      || imageEntry.byteLength <= 0) {
      fail(`teaching image manifest mismatch ${questionLabel}`);
    }
    manifestImagesByQuestionNumber.set(imageEntry.questionNumber, imageEntry as unknown as TeachingImageEntry);
  }
  const actualImageFileNames = readdirSync(artifactPaths.imageRootPath)
    .filter((fileName) => QUESTION_IMAGE_PATTERN.test(fileName))
    .sort();
  for (const questionNumber of reviewedQuestionNumbers) {
    const questionLabel = `q${String(questionNumber).padStart(3, '0')}`;
    const expectedFileName = `ai-trainer-${questionLabel}-teaching.webp`;
    if (!actualImageFileNames.includes(expectedFileName)) fail(`teaching image missing ${questionLabel}`);
    const imageEntry = manifestImagesByQuestionNumber.get(questionNumber);
    if (!imageEntry) fail(`teaching image missing ${questionLabel}`);
    const imagePath = path.join(artifactPaths.imageRootPath, expectedFileName);
    assertSafeArtifactPath(artifactPaths.projectRootPath, imagePath);
    const imageBytes = readFileSync(imagePath);
    if (imageEntry.sha256 !== sha256(imageBytes) || imageEntry.byteLength !== imageBytes.byteLength) {
      fail(`teaching image hash mismatch ${questionLabel}`);
    }
  }
  for (const actualImageFileName of actualImageFileNames) {
    const match = QUESTION_IMAGE_PATTERN.exec(actualImageFileName);
    const questionNumber = Number(match?.[1]);
    if (!Number.isInteger(questionNumber)
      || questionNumber < 1
      || questionNumber > EXPECTED_QUESTION_COUNT) {
      fail(`unexpected teaching image q${String(questionNumber).padStart(3, '0')}`);
    }
  }
}

function createVerifiedArtifact<T>(
  artifactRead: CoreArtifactRead,
  value: T,
): VerifiedAiTrainerArtifact<T> {
  return Object.freeze({
    bytes: artifactRead.bytes,
    text: artifactRead.bytes.toString('utf8'),
    sha256: artifactRead.sha256,
    byteLength: artifactRead.bytes.byteLength,
    value: deepFreezeJson(value),
  });
}

export function assertAiTrainerCompiledArtifactsCurrent(
  artifactPaths: AiTrainerCompiledArtifactPaths,
): VerifiedAiTrainerCompiledArtifacts {
  assertSafeArtifactPath(artifactPaths.projectRootPath, artifactPaths.manifestPath);
  const manifest = readManifest(artifactPaths.manifestPath);
  const verifiedArtifactByRelativePath = assertCoreFileHashes(manifest, artifactPaths);
  const verifiedDocuments = assertDocumentsAndAggregate(verifiedArtifactByRelativePath, manifest);
  const reviewedQuestionNumbers = verifiedDocuments.structuredIndex.questions.map((question) => (
    Number(question.questionNumber)
  ));
  assertTeachingImages(artifactPaths, manifest, reviewedQuestionNumbers);
  const rawBankArtifact = verifiedArtifactByRelativePath.get(CORE_ARTIFACTS[0][1]);
  const classificationArtifact = verifiedArtifactByRelativePath.get(CORE_ARTIFACTS[1][1]);
  const structuredIndexArtifact = verifiedArtifactByRelativePath.get(CORE_ARTIFACTS[2][1]);
  if (!rawBankArtifact || !classificationArtifact || !structuredIndexArtifact) {
    return fail('manifest core artifact entry missing');
  }
  return Object.freeze({
    rawBank: createVerifiedArtifact(rawBankArtifact, verifiedDocuments.rawBank),
    classification: createVerifiedArtifact(
      classificationArtifact,
      verifiedDocuments.classificationItems,
    ),
    structuredIndex: createVerifiedArtifact(
      structuredIndexArtifact,
      verifiedDocuments.structuredIndex,
    ),
    contentAggregateHash: manifest.contentAggregateHash,
  });
}

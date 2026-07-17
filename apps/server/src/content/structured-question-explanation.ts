import type { PublicStructuredQuestionExplanation } from '@xqq-study/shared';
import { createHash } from 'node:crypto';
import {
  readFileSync,
  realpathSync,
  statSync,
} from 'node:fs';
import path from 'node:path';
import type { StudyQuestion } from '../db/repository.js';
import { safeJsonParse } from '../utils/security-utils.js';
import {
  COMPILED_STRUCTURED_QUESTION_EXPLANATION_INDEX_SCHEMA,
  type CompiledStructuredQuestionExplanation,
  type CompiledStructuredQuestionExplanationIndex,
} from './structured-question-explanation.schema.js';

const HASH_PREFIX = 'sha256:';
const MAX_COMPILED_INDEX_BYTES = 64 * 1024 * 1024;
const QUESTION_IMAGE_PUBLIC_PATH_PREFIX = '/question-images/';

export interface VerifiedStructuredExplanationSnapshot {
  readonly bytes: Buffer;
  readonly text: string;
  readonly sha256: string;
  readonly byteLength: number;
  readonly value: unknown;
}

interface StructuredQuestionExplanationLoadBase {
  expectedExamId: number;
  questionImageDirectory: string;
}

export type StructuredQuestionExplanationLoadInput = StructuredQuestionExplanationLoadBase & (
  | {
    compiledFilePath: string;
    compiledSnapshot?: never;
  }
  | {
    compiledFilePath?: never;
    compiledSnapshot: VerifiedStructuredExplanationSnapshot;
  }
);

export interface StructuredQuestionExplanationIndex {
  get(
    questionBankExamId: number,
    questionNumber: number,
  ): PublicStructuredQuestionExplanation | undefined;
  matchesInputContentHash?(
    questionBankExamId: number,
    questionNumber: number,
    inputContentHash: string,
  ): boolean;
}

interface IndexedStructuredQuestionExplanation {
  inputContentHash: string;
  publicExplanation: PublicStructuredQuestionExplanation;
}

type StructuredQuestionPublicationState = 'publishable' | 'ambiguous';

let activeStructuredQuestionExplanationIndex: StructuredQuestionExplanationIndex | undefined;

export function setActiveStructuredQuestionExplanationIndex(
  index: StructuredQuestionExplanationIndex | undefined,
): void {
  activeStructuredQuestionExplanationIndex = index;
}

export function getActiveStructuredQuestionExplanationIndex(): StructuredQuestionExplanationIndex | undefined {
  return activeStructuredQuestionExplanationIndex;
}

export function createEmptyStructuredQuestionExplanationIndex(): StructuredQuestionExplanationIndex {
  return Object.freeze({
    get: () => undefined,
    matchesInputContentHash: () => false,
  });
}

export function computeStructuredQuestionInputHash(
  question: Pick<StudyQuestion, 'question' | 'options' | 'referenceAnswer'>,
  sourceAnswer = question.referenceAnswer,
): string {
  const inputAnchor = {
    options: question.options.map((option) => ({
      key: normalizeText(option.key),
      text: normalizeText(option.text),
    })),
    question: normalizeText(question.question),
    sourceAnswer: normalizeText(sourceAnswer),
  };
  return sha256(JSON.stringify(inputAnchor));
}

export function loadStructuredQuestionExplanationIndex(
  input: StructuredQuestionExplanationLoadInput,
): StructuredQuestionExplanationIndex {
  const untrustedDocument = readCompiledDocument(input);
  const parseResult = COMPILED_STRUCTURED_QUESTION_EXPLANATION_INDEX_SCHEMA.safeParse(untrustedDocument);
  if (!parseResult.success) {
    throw createSchemaError(parseResult.error.issues);
  }
  const compiledIndex = parseResult.data;
  assertIndexIdentity(compiledIndex, input.expectedExamId);
  assertContentAggregateHash(compiledIndex);
  const indexedExplanations = buildIndexedExplanations(
    compiledIndex,
    input.questionImageDirectory,
  );
  return Object.freeze({
    get(questionBankExamId: number, questionNumber: number) {
      if (questionBankExamId !== input.expectedExamId) {
        return undefined;
      }
      return indexedExplanations.get(questionNumber)?.publicExplanation;
    },
    matchesInputContentHash(
      questionBankExamId: number,
      questionNumber: number,
      inputContentHash: string,
    ) {
      if (questionBankExamId !== input.expectedExamId) {
        return false;
      }
      return indexedExplanations.get(questionNumber)?.inputContentHash === inputContentHash;
    },
  });
}

function readCompiledDocument(input: StructuredQuestionExplanationLoadInput): unknown {
  if (input.compiledSnapshot) {
    if (input.compiledSnapshot.byteLength <= 0
      || input.compiledSnapshot.byteLength > MAX_COMPILED_INDEX_BYTES
      || input.compiledSnapshot.bytes.byteLength !== input.compiledSnapshot.byteLength) {
      throw new Error('Invalid structured explanation snapshot size');
    }
    if (sha256(input.compiledSnapshot.bytes) !== input.compiledSnapshot.sha256
      || input.compiledSnapshot.bytes.toString('utf8') !== input.compiledSnapshot.text) {
      throw new Error('Structured explanation snapshot integrity mismatch');
    }
    return safeJsonParse(input.compiledSnapshot.text, { maxDepth: 20 });
  }
  const compiledFileStats = statSync(input.compiledFilePath);
  if (!compiledFileStats.isFile()
    || compiledFileStats.size <= 0
    || compiledFileStats.size > MAX_COMPILED_INDEX_BYTES) {
    throw new Error('Invalid structured explanation index size');
  }
  const compiledFileBytes = readFileSync(input.compiledFilePath);
  if (compiledFileBytes.byteLength !== compiledFileStats.size
    || compiledFileBytes.byteLength > MAX_COMPILED_INDEX_BYTES) {
    throw new Error('Structured explanation index changed while loading');
  }
  return safeJsonParse(compiledFileBytes.toString('utf8'), { maxDepth: 20 });
}

function createSchemaError(issues: Array<{ path: PropertyKey[]; message: string }>): Error {
  if (issues.some((issue) => issue.message === 'unsafe source url')) {
    return new Error('Invalid structured explanation index: unsafe source url');
  }
  if (issues.some((issue) => issue.path.includes('optionAnalysis'))) {
    return new Error('Invalid structured explanation index: option analysis missing or invalid');
  }
  if (issues.some((issue) => issue.message === 'unsafe teaching image path')) {
    return new Error('Invalid structured explanation index: unsafe teaching image path');
  }
  if (issues.some((issue) => issue.message.includes('unsafe'))) {
    return new Error('Invalid structured explanation index: unsafe compiled content');
  }
  return new Error('Invalid structured explanation index schema');
}

function assertIndexIdentity(
  compiledIndex: CompiledStructuredQuestionExplanationIndex,
  expectedExamId: number,
): void {
  if (compiledIndex.examId !== expectedExamId
    || compiledIndex.questionCount !== compiledIndex.questions.length) {
    throw new Error('Structured explanation index identity mismatch');
  }
  const questionNumbers = compiledIndex.questions.map((question) => question.questionNumber);
  if (new Set(questionNumbers).size !== questionNumbers.length) {
    throw new Error('Structured explanation question coverage mismatch');
  }
}

function assertContentAggregateHash(compiledIndex: CompiledStructuredQuestionExplanationIndex): void {
  const aggregateItems = compiledIndex.questions.map((question) => ({
    contentHash: question.contentHash,
    questionNumber: question.questionNumber,
  }));
  if (sha256(JSON.stringify(aggregateItems)) !== compiledIndex.contentAggregateHash) {
    throw new Error('Structured explanation content hash mismatch');
  }
}

function buildIndexedExplanations(
  compiledIndex: CompiledStructuredQuestionExplanationIndex,
  questionImageDirectory: string,
): ReadonlyMap<number, IndexedStructuredQuestionExplanation> {
  const realQuestionImageDirectory = resolveQuestionImageDirectory(questionImageDirectory);
  const indexedExplanations = new Map<number, IndexedStructuredQuestionExplanation>();
  const verifiedImageHashesByPublicPath = new Map<string, string>();
  for (const compiledQuestion of compiledIndex.questions) {
    assertQuestionPublicationState(compiledQuestion);
    assertOptionAnalysisKeys(compiledQuestion);
    verifyQuestionImage({
      publicPath: compiledQuestion.visualExplanation.assetPublicPath,
      expectedSha256: compiledQuestion.visualExplanation.assetSha256,
      realQuestionImageDirectory,
      verifiedImageHashesByPublicPath,
    });
    for (const evidence of compiledQuestion.evidence) {
      if (evidence.annotatedImagePublicPath) {
        verifyQuestionImage({
          publicPath: evidence.annotatedImagePublicPath,
          realQuestionImageDirectory,
          verifiedImageHashesByPublicPath,
        });
      }
    }
    indexedExplanations.set(compiledQuestion.questionNumber, Object.freeze({
      inputContentHash: compiledQuestion.inputContentHash,
      publicExplanation: deepFreeze(createPublicExplanation(compiledQuestion)),
    }));
  }
  return indexedExplanations;
}

function resolveQuestionImageDirectory(questionImageDirectory: string): string {
  try {
    const resolvedDirectory = realpathSync(path.resolve(questionImageDirectory));
    if (!statSync(resolvedDirectory).isDirectory()) {
      throw new Error('not a directory');
    }
    return resolvedDirectory;
  } catch {
    throw new Error('Structured explanation teaching image directory missing');
  }
}

function assertQuestionPublicationState(
  compiledQuestion: CompiledStructuredQuestionExplanation,
): StructuredQuestionPublicationState {
  const answerDecision = compiledQuestion.answerDecision;
  const review = compiledQuestion.review;
  const hasVerifiedReviewGates = review.optionCoverageComplete
    && review.termDefinitionsVerified
    && review.evidenceVerified
    && review.visualSemanticsVerified
    && review.authorAgent !== review.reviewerAgent;
  const hasApprovedReview = review.verdict === 'approved'
    && review.answerConsistent
    && hasVerifiedReviewGates;
  const hasIndependentAdjudicator = review.adjudicatorAgent !== null
    && review.adjudicatorAgent !== review.authorAgent
    && review.adjudicatorAgent !== review.reviewerAgent;
  const confirmedByAgreement = answerDecision.sourceAnswer === answerDecision.independentAnswer
    && review.adjudicatorAgent === null;
  const confirmedByAdjudication = answerDecision.sourceAnswer !== answerDecision.independentAnswer
    && hasIndependentAdjudicator;
  const hasPublishableAnswerDecision = answerDecision.status === 'confirmed'
    ? answerDecision.sourceAnswer === answerDecision.gradingAnswer
      && (confirmedByAgreement || confirmedByAdjudication)
    : answerDecision.status === 'corrected'
      ? answerDecision.gradingAnswer !== null
      && answerDecision.gradingAnswer !== answerDecision.sourceAnswer
      && hasIndependentAdjudicator
      : false;
  if (compiledQuestion.gradingEligible
    && hasPublishableAnswerDecision
    && hasApprovedReview) {
    return 'publishable';
  }

  const hasAmbiguousAnswerDecision = !compiledQuestion.gradingEligible
    && answerDecision.status === 'ambiguous'
    && answerDecision.gradingAnswer === null;
  const hasAmbiguousReview = review.verdict === 'needs-adjudication'
    && !review.answerConsistent
    && hasIndependentAdjudicator
    && hasVerifiedReviewGates;
  if (hasAmbiguousAnswerDecision && hasAmbiguousReview) {
    return 'ambiguous';
  }

  throw new Error('Structured explanation is not approved');
}

function assertOptionAnalysisKeys(compiledQuestion: CompiledStructuredQuestionExplanation): void {
  const optionKeys = compiledQuestion.explanation.optionAnalysis.map((item) => item.optionKey);
  const orderedKeys = [...optionKeys].sort();
  const answerValues = [
    compiledQuestion.answerDecision.sourceAnswer,
    compiledQuestion.answerDecision.independentAnswer,
    compiledQuestion.answerDecision.gradingAnswer,
  ].filter((answerValue): answerValue is string => answerValue !== null);
  if (optionKeys.length < 2
    || new Set(optionKeys).size !== optionKeys.length
    || orderedKeys.some((optionKey, optionIndex) => (
      optionKey.charCodeAt(0) !== 'A'.charCodeAt(0) + optionIndex
    ))
    || answerValues.some((answerValue) => (
      [...answerValue].some((answerOptionKey) => !optionKeys.includes(answerOptionKey))
    ))) {
    throw new Error('Structured explanation option analysis missing or invalid');
  }
}

function verifyQuestionImage(input: {
  publicPath: string;
  expectedSha256?: string;
  realQuestionImageDirectory: string;
  verifiedImageHashesByPublicPath: Map<string, string>;
}): void {
  const cachedImageHash = input.verifiedImageHashesByPublicPath.get(input.publicPath);
  if (cachedImageHash) {
    if (input.expectedSha256 && input.expectedSha256 !== cachedImageHash) {
      throw new Error('Structured explanation teaching image hash mismatch');
    }
    return;
  }
  if (!input.publicPath.startsWith(QUESTION_IMAGE_PUBLIC_PATH_PREFIX)) {
    throw new Error('Invalid structured explanation index: unsafe teaching image path');
  }
  const imageFileName = input.publicPath.slice(QUESTION_IMAGE_PUBLIC_PATH_PREFIX.length);
  const candidateImagePath = path.resolve(input.realQuestionImageDirectory, imageFileName);
  const relativeImagePath = path.relative(input.realQuestionImageDirectory, candidateImagePath);
  if (!imageFileName
    || relativeImagePath.startsWith('..')
    || path.isAbsolute(relativeImagePath)
    || imageFileName.includes('/')
    || imageFileName.includes('\\')) {
    throw new Error('Invalid structured explanation index: unsafe teaching image path');
  }
  let realImagePath: string;
  try {
    realImagePath = realpathSync(candidateImagePath);
    const realRelativeImagePath = path.relative(input.realQuestionImageDirectory, realImagePath);
    if (realRelativeImagePath.startsWith('..') || path.isAbsolute(realRelativeImagePath)) {
      throw new Error('outside image directory');
    }
    if (!statSync(realImagePath).isFile()) {
      throw new Error('not a file');
    }
  } catch (error) {
    if (error instanceof Error && error.message === 'outside image directory') {
      throw new Error('Invalid structured explanation index: unsafe teaching image path');
    }
    throw new Error('Structured explanation teaching image missing');
  }
  const imageBytes = readFileSync(realImagePath);
  if (imageBytes.byteLength === 0) {
    throw new Error('Structured explanation teaching image missing');
  }
  const actualImageHash = sha256(imageBytes);
  if (input.expectedSha256 && actualImageHash !== input.expectedSha256) {
    throw new Error('Structured explanation teaching image hash mismatch');
  }
  input.verifiedImageHashesByPublicPath.set(input.publicPath, actualImageHash);
}

function createPublicExplanation(
  compiledQuestion: CompiledStructuredQuestionExplanation,
): PublicStructuredQuestionExplanation {
  return {
    questionNumber: compiledQuestion.questionNumber,
    contentHash: compiledQuestion.contentHash,
    ...(compiledQuestion.analysisContentHash
      ? { analysisContentHash: compiledQuestion.analysisContentHash }
      : {}),
    classification: {
      chapter: compiledQuestion.classification.chapter,
      knowledgePoint: compiledQuestion.classification.knowledgePoint,
      relatedKnowledgePoints: [...compiledQuestion.classification.relatedKnowledgePoints],
      professionalTerms: [...compiledQuestion.classification.professionalTerms],
    },
    answerDecision: {
      sourceAnswer: compiledQuestion.answerDecision.sourceAnswer,
      independentAnswer: compiledQuestion.answerDecision.independentAnswer,
      gradingAnswer: compiledQuestion.answerDecision.gradingAnswer,
      status: compiledQuestion.answerDecision.status,
      reason: compiledQuestion.answerDecision.reason,
    },
    explanation: {
      examPoint: compiledQuestion.explanation.examPoint,
      coreConclusion: compiledQuestion.explanation.coreConclusion,
      reasoningSteps: [...compiledQuestion.explanation.reasoningSteps],
      optionAnalysis: structuredClone(compiledQuestion.explanation.optionAnalysis),
      termGlossary: structuredClone(compiledQuestion.explanation.termGlossary),
      relatedKnowledge: [...compiledQuestion.explanation.relatedKnowledge],
      commonMistakes: [...compiledQuestion.explanation.commonMistakes],
      memoryAid: compiledQuestion.explanation.memoryAid,
    },
    evidence: compiledQuestion.evidence.map((evidence) => ({
      sourceType: evidence.sourceType,
      title: evidence.title,
      locator: evidence.locator,
      supportedClaim: evidence.supportedClaim,
      ...(evidence.sourceUrl ? { sourceUrl: evidence.sourceUrl } : {}),
      ...(evidence.annotatedImagePublicPath
        ? { annotatedImagePublicPath: evidence.annotatedImagePublicPath }
        : {}),
    })),
    visualExplanation: {
      kind: compiledQuestion.visualExplanation.kind,
      assetPublicPath: compiledQuestion.visualExplanation.assetPublicPath,
      conceptBindings: [...compiledQuestion.visualExplanation.conceptBindings],
      generated: compiledQuestion.visualExplanation.generated,
      promptVersion: compiledQuestion.visualExplanation.promptVersion,
    },
    review: {
      authorAgent: compiledQuestion.review.authorAgent,
      reviewerAgent: compiledQuestion.review.reviewerAgent,
      verdict: compiledQuestion.review.verdict,
      answerConsistent: compiledQuestion.review.answerConsistent,
      optionCoverageComplete: compiledQuestion.review.optionCoverageComplete,
      termDefinitionsVerified: compiledQuestion.review.termDefinitionsVerified,
      evidenceVerified: compiledQuestion.review.evidenceVerified,
      visualSemanticsVerified: compiledQuestion.review.visualSemanticsVerified,
      reviewedContentHash: compiledQuestion.review.reviewedContentHash,
    },
  };
}

function normalizeText(value: string): string {
  return value.normalize('NFC').replace(/\r\n?/gu, '\n');
}

function sha256(value: string | Buffer): string {
  return `${HASH_PREFIX}${createHash('sha256').update(value).digest('hex')}`;
}

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) {
    return value;
  }
  for (const nestedValue of Object.values(value)) {
    deepFreeze(nestedValue);
  }
  return Object.freeze(value);
}

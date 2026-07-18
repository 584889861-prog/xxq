import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublicStructuredQuestionExplanation } from '@xqq-study/shared';
import {
  loadStructuredQuestionExplanationIndex,
  type StructuredQuestionExplanationIndex,
} from '../src/content/structured-question-explanation.js';
import type { CompiledStructuredQuestionExplanationIndex } from '../src/content/structured-question-explanation.schema.js';
import { serializeQuestion } from '../src/core/serializer.js';
import type { StudyQuestion } from '../src/db/repository.js';

const EXPECTED_EXAM_ID = 2026070501;
const QUESTION_IMAGE_FILE_NAME = 'ai-trainer-q001-teaching.webp';
const QUESTION_IMAGE_PUBLIC_PATH = `/question-images/${QUESTION_IMAGE_FILE_NAME}`;
const HASH_PATTERN = /^sha256:[a-f0-9]{64}$/u;

interface StructuredExplanationFixture {
  rootPath: string;
  compiledFilePath: string;
  questionImageDirectory: string;
  questionImagePath: string;
  question: StudyQuestion;
  document: CompiledStructuredQuestionExplanationIndex;
  writeDocument: (refreshAggregate?: boolean) => void;
}

const temporaryRoots: string[] = [];

afterEach(() => {
  for (const temporaryRoot of temporaryRoots.splice(0)) {
    rmSync(temporaryRoot, { force: true, recursive: true });
  }
});

function sha256(value: string | Buffer): string {
  return `sha256:${createHash('sha256').update(value).digest('hex')}`;
}

function createQuestionInputHash(question: Pick<StudyQuestion, 'question' | 'options' | 'referenceAnswer'>): string {
  return sha256(JSON.stringify({
    options: question.options.map((option) => ({
      key: option.key.normalize('NFC'),
      text: option.text.normalize('NFC'),
    })),
    question: question.question.normalize('NFC'),
    sourceAnswer: question.referenceAnswer.normalize('NFC'),
  }));
}

function createQuestion(): StudyQuestion {
  return {
    id: 41,
    questionBankExamId: EXPECTED_EXAM_ID,
    questionNumber: 1,
    type: '单选',
    question: '监督学习的核心特征是什么？',
    questionHtml: '监督学习的核心特征是什么？',
    options: [
      { key: 'A', text: '使用带标签样本学习映射', html: '使用带标签样本学习映射', isReference: true, images: [] },
      { key: 'B', text: '完全不需要训练数据', html: '完全不需要训练数据', isReference: false, images: [] },
    ],
    referenceAnswer: 'A',
    answerText: '参考答案：A',
    answerHtml: '',
    explanation: '',
    explanationHtml: '',
    answerConstraint: null,
    images: [],
    chapter: '机器学习与深度学习',
    knowledgePoint: '监督学习',
    difficulty: '中等',
    source: 'AI trainer',
    tags: ['监督学习'],
    state: {
      questionId: 41,
      isFavorite: false,
      isImportant: false,
      mastery: null,
      reviewLevel: 0,
      nextReviewAt: null,
      wrongCount: 0,
      correctCount: 0,
      answeredCount: 0,
      lastAnsweredAt: null,
    },
  };
}

function createQuestionImage(field: string, fileName: string): StudyQuestion['images'][number] {
  return {
    field,
    url: `https://example.com/${fileName}`,
    relativePath: `images/${fileName}`,
    localPath: `C:\\question-images\\${fileName}`,
    publicPath: `/question-images/${fileName}`,
  };
}

function createCompiledQuestion(
  question: StudyQuestion,
  imageSha256: string,
): CompiledStructuredQuestionExplanationIndex['questions'][number] {
  return {
    questionNumber: question.questionNumber,
    inputContentHash: createQuestionInputHash(question),
    contentHash: sha256('resolved-content-q001'),
    analysisContentHash: sha256('reviewed-content-q001'),
    gradingEligible: true,
    classification: {
      chapter: '机器学习与深度学习',
      knowledgePoint: '监督学习',
      secondaryChapter: null,
      difficulty: '中等',
      tags: ['监督学习'],
      relatedKnowledgePoints: ['训练集', '泛化能力'],
      professionalTerms: ['监督学习'],
    },
    answerDecision: {
      sourceAnswer: 'A',
      independentAnswer: 'A',
      gradingAnswer: 'A',
      status: 'confirmed',
      reason: '原答案与独立复核结论一致。',
      selectionCaveat: '按通常教材口径选择 A，特殊实现仅作为边界提示。',
    },
    explanation: {
      examPoint: '识别监督学习以带标签样本为输入。',
      coreConclusion: '监督学习从带标签样本中学习输入到输出的映射。',
      reasoningSteps: ['先判断样本是否带标签。', '再确认训练目标是否为预测标签。'],
      optionAnalysis: [
        { optionKey: 'A', conclusion: 'correct', reason: '该选项准确描述了监督学习。' },
        { optionKey: 'B', conclusion: 'incorrect', reason: '监督学习必须依赖训练样本。' },
      ],
      termGlossary: [{
        term: '监督学习',
        definition: '使用带标签数据学习预测函数的方法。',
        mechanism: '通过最小化预测值与标签之间的误差更新模型。',
        boundary: '无标签数据不属于典型监督学习输入。',
        relatedConcepts: ['分类', '回归'],
      }],
      relatedKnowledge: ['训练集', '泛化能力'],
      commonMistakes: ['把监督学习误认为不需要标签。'],
      memoryAid: '有标签、有目标、有误差反馈。',
    },
    evidence: [{
      sourceType: 'official-courseware',
      title: '人工智能训练师基础课件',
      locator: '第 12 页',
      supportedClaim: '监督学习使用带标签样本。',
      sourceUrl: 'https://example.com/courseware/supervised-learning',
    }],
    visualExplanation: {
      kind: 'generated-board',
      assetPublicPath: QUESTION_IMAGE_PUBLIC_PATH,
      assetSha256: imageSha256,
      conceptBindings: ['带标签样本', '训练', '预测'],
      generated: true,
      promptVersion: 'board-v1',
    },
    review: {
      authorAgent: 'author:q001-primary',
      reviewerAgent: 'reviewer:q001-independent',
      adjudicatorAgent: null,
      verdict: 'approved',
      answerConsistent: true,
      optionCoverageComplete: true,
      termDefinitionsVerified: true,
      evidenceVerified: true,
      visualSemanticsVerified: true,
      reviewedContentHash: sha256('reviewed-content-q001'),
    },
  };
}

function refreshContentAggregate(document: CompiledStructuredQuestionExplanationIndex): void {
  document.contentAggregateHash = sha256(JSON.stringify(document.questions.map((question) => ({
    contentHash: question.contentHash,
    questionNumber: question.questionNumber,
  }))));
}

function createFixture(): StructuredExplanationFixture {
  const rootPath = mkdtempSync(path.join(os.tmpdir(), 'structured-explanation-'));
  temporaryRoots.push(rootPath);
  const questionImageDirectory = path.join(rootPath, 'images');
  const compiledFilePath = path.join(rootPath, 'ai-trainer-structured-explanations.json');
  const questionImagePath = path.join(questionImageDirectory, QUESTION_IMAGE_FILE_NAME);
  mkdirSync(questionImageDirectory, { recursive: true });
  const imageBytes = Buffer.from('RIFF0000WEBP-AI-TRAINER-Q001');
  writeFileSync(questionImagePath, imageBytes);
  const question = createQuestion();
  const compiledQuestion = createCompiledQuestion(question, sha256(imageBytes));
  const document: CompiledStructuredQuestionExplanationIndex = {
    schemaVersion: 1,
    examId: EXPECTED_EXAM_ID,
    generatedFromResolvedAt: '2026-07-13T12:00:00.000+08:00',
    questionCount: 1,
    contentAggregateHash: sha256('pending'),
    questions: [compiledQuestion],
  };
  refreshContentAggregate(document);
  const writeDocument = (refreshAggregate = true) => {
    if (refreshAggregate) {
      refreshContentAggregate(document);
    }
    writeFileSync(compiledFilePath, `${JSON.stringify(document, null, 2)}\n`);
  };
  writeDocument();
  return {
    rootPath,
    compiledFilePath,
    questionImageDirectory,
    questionImagePath,
    question,
    document,
    writeDocument,
  };
}

function loadFixtureIndex(fixture: StructuredExplanationFixture): StructuredQuestionExplanationIndex {
  return loadStructuredQuestionExplanationIndex({
    compiledFilePath: fixture.compiledFilePath,
    expectedExamId: EXPECTED_EXAM_ID,
    questionImageDirectory: fixture.questionImageDirectory,
  });
}

describe('structured question explanation index', () => {
  it('loads an immutable public index once and never reads content files during requests', () => {
    const fixture = createFixture();
    const index = loadFixtureIndex(fixture);

    rmSync(fixture.compiledFilePath, { force: true });
    rmSync(fixture.questionImageDirectory, { force: true, recursive: true });

    const firstRead = index.get(EXPECTED_EXAM_ID, 1);
    const secondRead = index.get(EXPECTED_EXAM_ID, 1);
    expect(secondRead).toBe(firstRead);
    expect(firstRead).toEqual(expect.objectContaining({
      questionNumber: 1,
      contentHash: expect.stringMatching(HASH_PATTERN),
      answerDecision: expect.objectContaining({ status: 'confirmed', gradingAnswer: 'A' }),
      visualExplanation: expect.objectContaining({ assetPublicPath: QUESTION_IMAGE_PUBLIC_PATH }),
    }));
    expect(firstRead).not.toHaveProperty('inputContentHash');
    expect(firstRead).not.toHaveProperty('gradingEligible');
    expect(firstRead).not.toHaveProperty('analysisContentHash');
    expect(firstRead).not.toHaveProperty('review');
    expect(firstRead?.answerDecision).not.toHaveProperty('independentAnswer');
    expect(firstRead?.explanation).not.toHaveProperty('coreConclusion');
    expect(firstRead?.answerDecision.reason).toBe('识别监督学习以带标签样本为输入。');
    expect(JSON.stringify(firstRead)).not.toMatch(/作者|复核|reviewer|author:/u);
    expect(firstRead?.visualExplanation).not.toHaveProperty('assetSha256');
    expect(Object.isFrozen(firstRead)).toBe(true);
    expect(Object.isFrozen(firstRead?.explanation.optionAnalysis)).toBe(true);
    expect(index.get(1337, 1)).toBeUndefined();
  });

  it('accepts the verified manifest snapshot without reopening the compiled file', () => {
    const fixture = createFixture();
    const compiledFileBytes = readFileSync(fixture.compiledFilePath);
    rmSync(fixture.compiledFilePath, { force: true });

    const index = loadStructuredQuestionExplanationIndex({
      compiledSnapshot: Object.freeze({
        bytes: compiledFileBytes,
        text: compiledFileBytes.toString('utf8'),
        sha256: sha256(compiledFileBytes),
        byteLength: compiledFileBytes.byteLength,
        value: structuredClone(fixture.document),
      }),
      expectedExamId: EXPECTED_EXAM_ID,
      questionImageDirectory: fixture.questionImageDirectory,
    });

    expect(index.get(EXPECTED_EXAM_ID, 1)?.contentHash).toBe(
      fixture.document.questions[0]?.contentHash,
    );
  });

  it('keeps a legacy compiled explanation without an analysis hash loadable', () => {
    const fixture = createFixture();
    delete fixture.document.questions[0]!.analysisContentHash;
    fixture.writeDocument();

    const legacyExplanation = loadFixtureIndex(fixture).get(EXPECTED_EXAM_ID, 1);

    expect(legacyExplanation).not.toHaveProperty('analysisContentHash');
    expect(legacyExplanation).not.toHaveProperty('review');
  });

  it('rejects stale content hashes and unsafe source URLs', () => {
    const staleHashFixture = createFixture();
    staleHashFixture.document.questions[0]!.contentHash = sha256('tampered-content');
    staleHashFixture.writeDocument(false);
    expect(() => loadFixtureIndex(staleHashFixture)).toThrow(/content hash mismatch/u);

    const unsafeUrlFixture = createFixture();
    unsafeUrlFixture.document.questions[0]!.evidence[0]!.sourceUrl = 'javascript:alert(1)';
    unsafeUrlFixture.writeDocument();
    expect(() => loadFixtureIndex(unsafeUrlFixture)).toThrow(/unsafe source url/u);
  });

  it('rejects missing option analysis, missing or stale images, non-approved content, and image traversal', () => {
    const missingOptionFixture = createFixture();
    missingOptionFixture.document.questions[0]!.explanation.optionAnalysis.pop();
    missingOptionFixture.writeDocument();
    expect(() => loadFixtureIndex(missingOptionFixture)).toThrow(/option analysis/u);

    const missingImageFixture = createFixture();
    rmSync(missingImageFixture.questionImagePath, { force: true });
    expect(() => loadFixtureIndex(missingImageFixture)).toThrow(/teaching image missing/u);

    const staleImageFixture = createFixture();
    writeFileSync(staleImageFixture.questionImagePath, 'tampered-image');
    expect(() => loadFixtureIndex(staleImageFixture)).toThrow(/teaching image hash mismatch/u);

    const nonApprovedFixture = createFixture();
    nonApprovedFixture.document.questions[0]!.review.verdict = 'rejected';
    nonApprovedFixture.writeDocument();
    expect(() => loadFixtureIndex(nonApprovedFixture)).toThrow(/not approved/u);

    const traversalFixture = createFixture();
    traversalFixture.document.questions[0]!.visualExplanation.assetPublicPath = '/question-images/../secret.webp';
    traversalFixture.writeDocument();
    expect(() => loadFixtureIndex(traversalFixture)).toThrow(/unsafe teaching image path/u);
  });

  it('accepts an answer correction only after an approved adjudicated review', () => {
    const fixture = createFixture();
    const compiledQuestion = fixture.document.questions[0]!;
    compiledQuestion.answerDecision = {
      sourceAnswer: 'A',
      independentAnswer: 'B',
      gradingAnswer: 'B',
      status: 'corrected',
      reason: '独立复核与裁决依据证据将答案由 A 修正为 B。',
    };
    compiledQuestion.review.adjudicatorAgent = 'adjudicator:q001-final';
    fixture.writeDocument();

    const index = loadFixtureIndex(fixture);

    expect(index.get(EXPECTED_EXAM_ID, 1)?.answerDecision).toEqual(expect.objectContaining({
      sourceAnswer: 'A',
      gradingAnswer: 'B',
      status: 'corrected',
    }));
  });

  it('accepts the original answer only after an independent adjudicator resolves blind-review disagreement', () => {
    const fixture = createFixture();
    const compiledQuestion = fixture.document.questions[0]!;
    compiledQuestion.answerDecision.independentAnswer = 'B';
    compiledQuestion.review.adjudicatorAgent = 'adjudicator:q001-final';
    fixture.writeDocument();

    const index = loadFixtureIndex(fixture);

    const publishedAnswerDecision = index.get(EXPECTED_EXAM_ID, 1)?.answerDecision;
    expect(publishedAnswerDecision).toEqual(expect.objectContaining({
      sourceAnswer: 'A',
      gradingAnswer: 'A',
      status: 'confirmed',
    }));
    expect(publishedAnswerDecision).not.toHaveProperty('independentAnswer');

    const conflictedRoleFixture = createFixture();
    conflictedRoleFixture.document.questions[0]!.answerDecision.independentAnswer = 'B';
    conflictedRoleFixture.document.questions[0]!.review.adjudicatorAgent = (
      conflictedRoleFixture.document.questions[0]!.review.reviewerAgent
    );
    conflictedRoleFixture.writeDocument();

    expect(() => loadFixtureIndex(conflictedRoleFixture)).toThrow(/not approved/u);
  });

  it('accepts an agreed original answer after an independent best-answer adjudication', () => {
    const fixture = createFixture();
    const compiledQuestion = fixture.document.questions[0]!;
    compiledQuestion.review.adjudicatorAgent = 'adjudicator:q001-best-answer';
    fixture.writeDocument();

    const index = loadFixtureIndex(fixture);

    expect(index.get(EXPECTED_EXAM_ID, 1)?.answerDecision).toEqual(expect.objectContaining({
      sourceAnswer: 'A',
      gradingAnswer: 'A',
      status: 'confirmed',
    }));

    const conflictedRoleFixture = createFixture();
    conflictedRoleFixture.document.questions[0]!.review.adjudicatorAgent = (
      conflictedRoleFixture.document.questions[0]!.review.authorAgent
    );
    conflictedRoleFixture.writeDocument();

    expect(() => loadFixtureIndex(conflictedRoleFixture)).toThrow(/not approved/u);
  });

  it('validates and publishes a well-formed ambiguous question without a grading answer', () => {
    const fixture = createFixture();
    const compiledQuestion = fixture.document.questions[0]!;
    compiledQuestion.gradingEligible = false;
    compiledQuestion.answerDecision = {
      sourceAnswer: 'A',
      independentAnswer: 'B',
      gradingAnswer: null,
      status: 'ambiguous',
      reason: '现有证据不足以形成唯一答案，等待进一步裁决。',
    };
    compiledQuestion.review.adjudicatorAgent = 'adjudicator:q001-final';
    compiledQuestion.review.verdict = 'needs-adjudication';
    compiledQuestion.review.answerConsistent = false;
    fixture.writeDocument();

    const index = loadFixtureIndex(fixture);

    const publishedAnswerDecision = index.get(EXPECTED_EXAM_ID, 1)?.answerDecision;
    expect(publishedAnswerDecision).toEqual(expect.objectContaining({
      sourceAnswer: 'A',
      gradingAnswer: null,
      status: 'ambiguous',
    }));
    expect(publishedAnswerDecision).not.toHaveProperty('independentAnswer');
  });

  it('still rejects malformed or unsafe ambiguous content before publication', () => {
    const malformedFixture = createFixture();
    const malformedQuestion = malformedFixture.document.questions[0]!;
    malformedQuestion.answerDecision = {
      sourceAnswer: 'A',
      independentAnswer: null,
      gradingAnswer: null,
      status: 'ambiguous',
      reason: '现有证据不足以形成唯一答案，等待进一步裁决。',
    };
    malformedQuestion.review.adjudicatorAgent = 'adjudicator:q001-final';
    malformedQuestion.review.verdict = 'needs-adjudication';
    malformedQuestion.review.answerConsistent = false;
    malformedFixture.writeDocument();
    expect(() => loadFixtureIndex(malformedFixture)).toThrow(/not approved/u);

    const unsafeFixture = createFixture();
    const unsafeQuestion = unsafeFixture.document.questions[0]!;
    unsafeQuestion.gradingEligible = false;
    unsafeQuestion.answerDecision = {
      sourceAnswer: 'A',
      independentAnswer: null,
      gradingAnswer: null,
      status: 'ambiguous',
      reason: '现有证据不足以形成唯一答案，等待进一步裁决。',
    };
    unsafeQuestion.review.adjudicatorAgent = 'adjudicator:q001-final';
    unsafeQuestion.review.verdict = 'needs-adjudication';
    unsafeQuestion.review.answerConsistent = false;
    unsafeQuestion.visualExplanation.assetPublicPath = '/question-images/../secret.webp';
    unsafeFixture.writeDocument();
    expect(() => loadFixtureIndex(unsafeFixture)).toThrow(/unsafe teaching image path/u);
  });
});

describe('structured explanation serialization', () => {
  it('never exposes the reviewed explanation before the answer is visible', () => {
    const fixture = createFixture();
    const questionImage = createQuestionImage('questionHtml', 'question.webp');
    const optionImage = createQuestionImage('option:A', 'option-a.webp');
    const answerImage = createQuestionImage('answerHtml', 'answer.webp');
    const explanationImage = createQuestionImage('explanationHtml', 'explanation.webp');
    const structuredTeachingImage = createQuestionImage('structuredExplanation', 'teaching.webp');
    const questionWithPrivateAnswerMetadata: StudyQuestion = {
      ...fixture.question,
      options: fixture.question.options.map((option, optionIndex) => ({
        ...option,
        images: optionIndex === 0
          ? [optionImage, answerImage]
          : [],
      })),
      images: [
        questionImage,
        optionImage,
        answerImage,
        explanationImage,
        structuredTeachingImage,
      ],
    };
    const loadedIndex = loadFixtureIndex(fixture);
    const getExplanation = vi.fn(loadedIndex.get.bind(loadedIndex));
    const index: StructuredQuestionExplanationIndex = { get: getExplanation };

    const serializedQuestion = serializeQuestion(questionWithPrivateAnswerMetadata, false, {
      structuredQuestionExplanationIndex: index,
    });

    expect(serializedQuestion).not.toHaveProperty('structuredExplanation');
    expect(serializedQuestion.options.every((option) => !Object.hasOwn(option, 'isReference'))).toBe(true);
    expect(serializedQuestion.options[0]?.images).toEqual([optionImage]);
    expect(serializedQuestion.images).toEqual([questionImage, optionImage]);
    expect(getExplanation).not.toHaveBeenCalled();

    const answeredQuestion = serializeQuestion(questionWithPrivateAnswerMetadata, true, {
      structuredQuestionExplanationIndex: index,
    });
    expect(answeredQuestion.options.map((option) => option.isReference)).toEqual([true, false]);
    expect(answeredQuestion.options[0]?.images).toEqual([optionImage, answerImage]);
    expect(answeredQuestion.images).toEqual(questionWithPrivateAnswerMetadata.images);
  });

  it('attaches only the safe public explanation after the answer is visible', () => {
    const fixture = createFixture();
    const index = loadFixtureIndex(fixture);

    const serializedQuestion = serializeQuestion(fixture.question, true, {
      structuredQuestionExplanationIndex: index,
    });

    expect(serializedQuestion.structuredExplanation).toEqual(
      index.get(EXPECTED_EXAM_ID, fixture.question.questionNumber),
    );
  });

  it('matches a corrected database answer against the immutable source answer anchor', () => {
    const fixture = createFixture();
    const compiledQuestion = fixture.document.questions[0]!;
    compiledQuestion.answerDecision = {
      sourceAnswer: 'A',
      independentAnswer: 'B',
      gradingAnswer: 'B',
      status: 'corrected',
      reason: '原答案 A 已经独立复核并裁决为 B。',
    };
    compiledQuestion.review.adjudicatorAgent = 'adjudicator:q001-final';
    fixture.writeDocument();
    const index = loadFixtureIndex(fixture);
    const correctedQuestion: StudyQuestion = {
      ...fixture.question,
      referenceAnswer: 'B',
      options: fixture.question.options.map((option) => ({
        ...option,
        isReference: option.key === 'B',
      })),
    };

    const serializedQuestion = serializeQuestion(correctedQuestion, true, {
      structuredQuestionExplanationIndex: index,
    });

    expect(serializedQuestion.structuredExplanation?.answerDecision).toEqual(expect.objectContaining({
      sourceAnswer: 'A',
      gradingAnswer: 'B',
    }));
  });

  it('attaches an ambiguous explanation only after the database answer has been neutralized', () => {
    const fixture = createFixture();
    const compiledQuestion = fixture.document.questions[0]!;
    compiledQuestion.gradingEligible = false;
    compiledQuestion.answerDecision = {
      sourceAnswer: 'A',
      independentAnswer: null,
      gradingAnswer: null,
      status: 'ambiguous',
      reason: '现有证据不足以形成唯一答案，暂不计分。',
    };
    compiledQuestion.review.adjudicatorAgent = 'adjudicator:q001-final';
    compiledQuestion.review.verdict = 'needs-adjudication';
    compiledQuestion.review.answerConsistent = false;
    fixture.writeDocument();
    const index = loadFixtureIndex(fixture);
    const neutralizedQuestion: StudyQuestion = {
      ...fixture.question,
      referenceAnswer: '',
      options: fixture.question.options.map((option) => ({
        ...option,
        isReference: false,
      })),
    };

    const serializedQuestion = serializeQuestion(neutralizedQuestion, true, {
      structuredQuestionExplanationIndex: index,
    });

    expect(serializedQuestion.referenceAnswer).toBe('');
    expect(serializedQuestion.structuredExplanation?.answerDecision).toEqual(expect.objectContaining({
      sourceAnswer: 'A',
      gradingAnswer: null,
      status: 'ambiguous',
    }));
  });

  it('refuses an ambiguous explanation while the database still exposes a reference answer', () => {
    const fixture = createFixture();
    const compiledQuestion = fixture.document.questions[0]!;
    compiledQuestion.gradingEligible = false;
    compiledQuestion.answerDecision = {
      sourceAnswer: 'A',
      independentAnswer: null,
      gradingAnswer: null,
      status: 'ambiguous',
      reason: '现有证据不足以形成唯一答案，暂不计分。',
    };
    compiledQuestion.review.adjudicatorAgent = 'adjudicator:q001-final';
    compiledQuestion.review.verdict = 'needs-adjudication';
    compiledQuestion.review.answerConsistent = false;
    fixture.writeDocument();
    const index = loadFixtureIndex(fixture);
    const errorLogger = vi.fn();

    const serializedQuestion = serializeQuestion(fixture.question, true, {
      structuredQuestionExplanationIndex: index,
      logger: { error: errorLogger },
    });

    expect(serializedQuestion).not.toHaveProperty('structuredExplanation');
    expect(errorLogger).toHaveBeenCalledWith(
      { questionBankExamId: EXPECTED_EXAM_ID, questionNumber: 1 },
      'structured question explanation reference option mismatch',
    );
  });

  it('refuses a structured explanation when the current database answer drifted from the grading answer', () => {
    const fixture = createFixture();
    const index = loadFixtureIndex(fixture);
    const driftedQuestion: StudyQuestion = {
      ...fixture.question,
      referenceAnswer: 'B',
      options: fixture.question.options.map((option) => ({
        ...option,
        isReference: option.key === 'B',
      })),
    };
    const errorLogger = vi.fn();

    const serializedQuestion = serializeQuestion(driftedQuestion, true, {
      structuredQuestionExplanationIndex: index,
      logger: { error: errorLogger },
    });

    expect(serializedQuestion).not.toHaveProperty('structuredExplanation');
    expect(errorLogger).toHaveBeenCalledWith(
      { questionBankExamId: EXPECTED_EXAM_ID, questionNumber: 1 },
      'structured question explanation input hash mismatch',
    );
  });

  it('refuses a structured explanation when option reference flags disagree with the grading answer', () => {
    const fixture = createFixture();
    const index = loadFixtureIndex(fixture);
    const inconsistentQuestion: StudyQuestion = {
      ...fixture.question,
      options: fixture.question.options.map((option) => ({
        ...option,
        isReference: option.key === 'B',
      })),
    };
    const errorLogger = vi.fn();

    const serializedQuestion = serializeQuestion(inconsistentQuestion, true, {
      structuredQuestionExplanationIndex: index,
      logger: { error: errorLogger },
    });

    expect(serializedQuestion).not.toHaveProperty('structuredExplanation');
    expect(errorLogger).toHaveBeenCalledWith(
      { questionBankExamId: EXPECTED_EXAM_ID, questionNumber: 1 },
      'structured question explanation reference option mismatch',
    );
  });

  it('refuses a stale question hash and logs identifiers without question or answer content', () => {
    const fixture = createFixture();
    const index = loadFixtureIndex(fixture);
    const sensitiveQuestionText = '敏感题干-不得进入日志';
    const sensitiveOptionText = '敏感选项-不得进入日志';
    const staleQuestion: StudyQuestion = {
      ...fixture.question,
      question: sensitiveQuestionText,
      options: fixture.question.options.map((option, optionIndex) => ({
        ...option,
        text: optionIndex === 0 ? sensitiveOptionText : option.text,
      })),
    };
    const errorLogger = vi.fn();

    const serializedQuestion = serializeQuestion(staleQuestion, true, {
      structuredQuestionExplanationIndex: index,
      logger: { error: errorLogger },
    });

    expect(serializedQuestion).not.toHaveProperty('structuredExplanation');
    expect(errorLogger).toHaveBeenCalledWith(
      {
        questionBankExamId: EXPECTED_EXAM_ID,
        questionNumber: 1,
      },
      'structured question explanation input hash mismatch',
    );
    const serializedLogArguments = JSON.stringify(errorLogger.mock.calls);
    expect(serializedLogArguments).not.toContain(sensitiveQuestionText);
    expect(serializedLogArguments).not.toContain(sensitiveOptionText);
    expect(serializedLogArguments).not.toContain(staleQuestion.referenceAnswer);
  });

  it('refuses an explanation that omits one of the current question options', () => {
    const fixture = createFixture();
    const questionWithAdditionalOption: StudyQuestion = {
      ...fixture.question,
      options: [
        ...fixture.question.options,
        { key: 'C', text: '遗漏分析的选项', html: '遗漏分析的选项', isReference: false, images: [] },
      ],
    };
    fixture.document.questions[0]!.inputContentHash = createQuestionInputHash(
      questionWithAdditionalOption,
    );
    fixture.writeDocument();
    const index = loadFixtureIndex(fixture);
    const errorLogger = vi.fn();

    const serializedQuestion = serializeQuestion(questionWithAdditionalOption, true, {
      structuredQuestionExplanationIndex: index,
      logger: { error: errorLogger },
    });

    expect(serializedQuestion).not.toHaveProperty('structuredExplanation');
    expect(errorLogger).toHaveBeenCalledWith(
      { questionBankExamId: EXPECTED_EXAM_ID, questionNumber: 1 },
      'structured question explanation option coverage mismatch',
    );
  });

  it('keeps the shared public type assignable to the serialized response', () => {
    const fixture = createFixture();
    const index = loadFixtureIndex(fixture);
    const explanation: PublicStructuredQuestionExplanation | undefined = serializeQuestion(
      fixture.question,
      true,
      { structuredQuestionExplanationIndex: index },
    ).structuredExplanation;

    expect(explanation?.questionNumber).toBe(1);
  });
});

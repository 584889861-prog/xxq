import { describe, expect, it } from 'vitest';
import {
  AI_TRAINER_LEARNING_TOPIC_DEFINITIONS,
  resolveAiTrainerEvidence,
} from '../src/learning-center/ai-trainer-learning-center-index.js';
import { buildLearningCenterResponse } from '../src/learning-center/learning-center.js';

const AI_TRAINER_STANDARD_DOCUMENT_NAME = '人工智能训练师国家职业技能标准（2021年版）';
const MATCHING_CHAPTER = '机器学习与深度学习';
const MATCHING_KNOWLEDGE_POINT = '监督学习';

const VERIFIED_FALLBACK_EVIDENCE = [
  {
    chapter: '职业道德与法律法规',
    knowledgePoint: '职业道德',
    unitNumber: 7,
    snippet: '第 7 页列出的基本要求包括职业道德、计算机通用知识和相关法律法规知识。',
  },
  {
    chapter: '人工智能训练师综合知识',
    knowledgePoint: '人工智能基础',
    unitNumber: 4,
    snippet: '第 4 页给出人工智能训练师的职业定义与技能等级。',
  },
  {
    chapter: '计算机与网络基础',
    knowledgePoint: '计算机基础',
    unitNumber: 7,
    snippet: '第 7 页将计算机通用知识列入基础知识要求。',
  },
  {
    chapter: '机器学习与深度学习',
    knowledgePoint: '监督学习',
    unitNumber: 11,
    snippet: '第 11 页的工作要求包括算法训练、测试集、测试报告和错误案例分析。',
  },
  {
    chapter: '数据采集清洗与标注',
    knowledgePoint: '数据清洗',
    unitNumber: 8,
    snippet: '第 8 页的工作要求包括数据采集、数据处理、数据清洗和数据标注。',
  },
  {
    chapter: 'AI 产品运营与培训',
    knowledgePoint: '产品运营',
    unitNumber: 16,
    snippet: '第 16 页的工作要求包括产品运营、平台推广、多智能产品方案以及培训与指导。',
  },
  {
    chapter: '大模型与智能体应用',
    knowledgePoint: '智能体应用',
    unitNumber: 16,
    snippet: '第 16 页涉及多智能产品方案和平台推广；这里只作为大模型与智能体应用题目的关联职业边界，不代表标准定义了大模型或智能体。',
  },
] as const;

const VALID_PDF_EVIDENCE = {
  documentName: '人工智能内容证据摘要.pdf',
  sourceType: 'pdf',
  unitType: 'page',
  unitNumber: 11,
  snippet: '算法训练证据摘要。',
} as const;

const MATCHING_FALLBACK_EVIDENCE = [{
  documentName: AI_TRAINER_STANDARD_DOCUMENT_NAME,
  sourceType: 'pdf',
  unitType: 'page',
  unitNumber: 11,
  snippet: '第 11 页的工作要求包括算法训练、测试集、测试报告和错误案例分析。',
}] as const;

function createCompiledEvidenceSummary(evidence: unknown): unknown {
  return [{
    chapter: MATCHING_CHAPTER,
    knowledgePoint: MATCHING_KNOWLEDGE_POINT,
    evidence,
  }];
}

function resolveMatchingEvidence(compiledEvidenceSummaries: unknown) {
  return resolveAiTrainerEvidence(
    MATCHING_CHAPTER,
    MATCHING_KNOWLEDGE_POINT,
    compiledEvidenceSummaries
  );
}

describe('AI trainer learning center index', () => {
  it('uses the verified standard page mapped to each AI trainer chapter', () => {
    for (const expectedFallback of VERIFIED_FALLBACK_EVIDENCE) {
      expect(resolveAiTrainerEvidence(
        expectedFallback.chapter,
        expectedFallback.knowledgePoint
      )).toEqual([{
        documentName: AI_TRAINER_STANDARD_DOCUMENT_NAME,
        sourceType: 'pdf',
        unitType: 'page',
        unitNumber: expectedFallback.unitNumber,
        snippet: expectedFallback.snippet,
      }]);
    }
  });

  it('keeps the question-count and weight vectors aligned at one hundred percent', () => {
    expect(AI_TRAINER_LEARNING_TOPIC_DEFINITIONS.map((topicDefinition) => (
      topicDefinition.questionCount
    ))).toEqual([22, 138, 103, 105, 100, 26, 6]);
    expect(AI_TRAINER_LEARNING_TOPIC_DEFINITIONS.map((topicDefinition) => (
      topicDefinition.examWeightPercent
    ))).toEqual([4.4, 27.6, 20.6, 21, 20, 5.2, 1.2]);
    expect(AI_TRAINER_LEARNING_TOPIC_DEFINITIONS.reduce((weightSum, topicDefinition) => (
      weightSum + topicDefinition.examWeightPercent
    ), 0)).toBe(100);
  });

  it('accepts only matching PDF pages and PPTX slides from compiled evidence', () => {
    const validPptxEvidence = {
      documentName: '人工智能内容证据摘要.pptx',
      sourceType: 'pptx',
      unitType: 'slide',
      unitNumber: 6,
      snippet: '模型测试证据摘要。',
    } as const;

    expect(resolveMatchingEvidence(createCompiledEvidenceSummary([
      VALID_PDF_EVIDENCE,
      validPptxEvidence,
    ]))).toEqual([VALID_PDF_EVIDENCE, validPptxEvidence]);
    expect(resolveMatchingEvidence(createCompiledEvidenceSummary([
      { ...VALID_PDF_EVIDENCE, sourceType: 'pdf', unitType: 'slide' },
      { ...validPptxEvidence, sourceType: 'pptx', unitType: 'page' },
    ]))).toEqual(MATCHING_FALLBACK_EVIDENCE);
  });

  it.each([
    ['null input', null],
    ['non-array input', { evidence: [VALID_PDF_EVIDENCE] }],
    ['null summary', [null]],
    ['non-string summary fields', [{ chapter: 1, knowledgePoint: true, evidence: [VALID_PDF_EVIDENCE] }]],
    ['null evidence array', createCompiledEvidenceSummary(null)],
    ['absolute Windows path', createCompiledEvidenceSummary([{ ...VALID_PDF_EVIDENCE, documentName: 'C:\\temp\\evidence.pdf' }])],
    ['UNC document path', createCompiledEvidenceSummary([{ ...VALID_PDF_EVIDENCE, documentName: '\\\\server\\share\\evidence.pdf' }])],
    ['absolute POSIX path', createCompiledEvidenceSummary([{ ...VALID_PDF_EVIDENCE, documentName: '/tmp/evidence.pdf' }])],
    ['forward-slash path', createCompiledEvidenceSummary([{ ...VALID_PDF_EVIDENCE, documentName: 'folder/evidence.pdf' }])],
    ['backslash path', createCompiledEvidenceSummary([{ ...VALID_PDF_EVIDENCE, documentName: 'folder\\evidence.pdf' }])],
    ['control character', createCompiledEvidenceSummary([{ ...VALID_PDF_EVIDENCE, snippet: '证据\u0000摘要' }])],
    ['HTML tag', createCompiledEvidenceSummary([{ ...VALID_PDF_EVIDENCE, snippet: '<script>unsafe</script>' }])],
    ['overlong document name', createCompiledEvidenceSummary([{ ...VALID_PDF_EVIDENCE, documentName: `${'证'.repeat(201)}.pdf` }])],
    ['overlong snippet', createCompiledEvidenceSummary([{ ...VALID_PDF_EVIDENCE, snippet: '证'.repeat(2_001) }])],
    ['zero unit number', createCompiledEvidenceSummary([{ ...VALID_PDF_EVIDENCE, unitNumber: 0 }])],
    ['fractional unit number', createCompiledEvidenceSummary([{ ...VALID_PDF_EVIDENCE, unitNumber: 1.5 }])],
    ['excessive unit number', createCompiledEvidenceSummary([{ ...VALID_PDF_EVIDENCE, unitNumber: 10_001 }])],
    ['historical product marker', createCompiledEvidenceSummary([{ ...VALID_PDF_EVIDENCE, documentName: 'HCIP 证据.pdf' }])],
    ['oversized evidence array', createCompiledEvidenceSummary(Array.from({ length: 3 }, () => VALID_PDF_EVIDENCE))],
    ['oversized summary array', Array.from({ length: 501 }, () => ({
      chapter: MATCHING_CHAPTER,
      knowledgePoint: MATCHING_KNOWLEDGE_POINT,
      evidence: [VALID_PDF_EVIDENCE],
    }))],
  ])('safely falls back for %s', (_caseName, compiledEvidenceSummaries) => {
    expect(() => resolveMatchingEvidence(compiledEvidenceSummaries)).not.toThrow();
    expect(resolveMatchingEvidence(compiledEvidenceSummaries)).toEqual(MATCHING_FALLBACK_EVIDENCE);
  });

  it('skips invalid summaries and evidence while retaining a later valid item', () => {
    const compiledEvidenceSummaries = [
      null,
      {
        chapter: MATCHING_CHAPTER,
        knowledgePoint: MATCHING_KNOWLEDGE_POINT,
        evidence: [
          { ...VALID_PDF_EVIDENCE, documentName: 'folder/evidence.pdf' },
          VALID_PDF_EVIDENCE,
        ],
      },
    ];

    expect(resolveMatchingEvidence(compiledEvidenceSummaries)).toEqual([VALID_PDF_EVIDENCE]);
  });

  it.each([
    ['Windows drive path', '证据来自 C:\\Users\\admin\\secret\\source.pdf。'],
    ['UNC path', '证据来自 \\\\server\\share\\secret.pdf。'],
    ['POSIX path', '证据来自 /home/runner/secret/source.pdf。'],
  ])('rejects a %s from a compiled evidence snippet', (_caseName, snippet) => {
    expect(resolveMatchingEvidence(createCompiledEvidenceSummary([{
      ...VALID_PDF_EVIDENCE,
      snippet,
    }]))).toEqual(MATCHING_FALLBACK_EVIDENCE);
  });

  it('rejects absolute paths from optional output text fields', () => {
    expect(resolveMatchingEvidence(createCompiledEvidenceSummary([{
      ...VALID_PDF_EVIDENCE,
      unitTitle: '来源 \\\\server\\share\\secret.pdf',
    }]))).toEqual(MATCHING_FALLBACK_EVIDENCE);
  });

  it.each([
    ['snippet at line start', 'snippet', '/data/private/source.pdf'],
    ['snippet after whitespace', 'snippet', '读取 /app/secrets/key.txt 失败'],
    ['unitTitle after English punctuation', 'unitTitle', '来源(/tmp)'],
    ['unitTitle after Chinese punctuation', 'unitTitle', '路径：/opt/xqq/.env'],
  ] as const)('rejects a general POSIX path from %s', (_caseName, fieldName, fieldValue) => {
    expect(resolveMatchingEvidence(createCompiledEvidenceSummary([{
      ...VALID_PDF_EVIDENCE,
      [fieldName]: fieldValue,
    }]))).toEqual(MATCHING_FALLBACK_EVIDENCE);
  });

  it('allows API route names and ordinary slash-delimited text', () => {
    const evidenceWithApiRouteText = {
      ...VALID_PDF_EVIDENCE,
      snippet: '通过 /api/ai/explain 调用模型，输入/输出均需校验。',
      unitTitle: 'API /api/ai/explain 使用说明',
    };

    expect(resolveMatchingEvidence(createCompiledEvidenceSummary([
      evidenceWithApiRouteText,
    ]))).toEqual([VALID_PDF_EVIDENCE].map((evidence) => ({
      ...evidence,
      snippet: evidenceWithApiRouteText.snippet,
    })));
  });

  it('allows HTTPS URLs without treating their path as a POSIX file path', () => {
    const evidenceWithUrlText = {
      ...VALID_PDF_EVIDENCE,
      snippet: '公开来源 https://example.com/docs/source.pdf 可供核验。',
      unitTitle: 'https://example.com/docs',
    };

    expect(resolveMatchingEvidence(createCompiledEvidenceSummary([
      evidenceWithUrlText,
    ]))).toEqual([{
      ...VALID_PDF_EVIDENCE,
      snippet: evidenceWithUrlText.snippet,
    }]);
  });

  it('enforces the per-snippet and per-summary evidence limits', () => {
    const maximumSnippetEvidence = {
      ...VALID_PDF_EVIDENCE,
      snippet: '证'.repeat(768),
    };

    expect(resolveMatchingEvidence(createCompiledEvidenceSummary([
      maximumSnippetEvidence,
    ]))).toEqual([maximumSnippetEvidence]);
    expect(resolveMatchingEvidence(createCompiledEvidenceSummary([{
      ...maximumSnippetEvidence,
      snippet: '证'.repeat(769),
    }]))).toEqual(MATCHING_FALLBACK_EVIDENCE);
    expect(resolveMatchingEvidence(createCompiledEvidenceSummary([
      VALID_PDF_EVIDENCE,
      { ...VALID_PDF_EVIDENCE, unitNumber: 12 },
      { ...VALID_PDF_EVIDENCE, unitNumber: 13 },
    ]))).toEqual(MATCHING_FALLBACK_EVIDENCE);
  });

  it('falls back when the compiled collection exceeds the total evidence limit', () => {
    const compiledEvidenceSummaries = Array.from({ length: 251 }, (_, summaryIndex) => ({
      chapter: summaryIndex === 0 ? MATCHING_CHAPTER : `章节 ${summaryIndex}`,
      knowledgePoint: summaryIndex === 0 ? MATCHING_KNOWLEDGE_POINT : `知识点 ${summaryIndex}`,
      evidence: [
        { ...VALID_PDF_EVIDENCE, unitNumber: summaryIndex * 2 + 1 },
        { ...VALID_PDF_EVIDENCE, unitNumber: summaryIndex * 2 + 2 },
      ],
    }));

    expect(resolveMatchingEvidence(compiledEvidenceSummaries)).toEqual(MATCHING_FALLBACK_EVIDENCE);
  });

  it('falls back when the compiled collection exceeds the total text limit', () => {
    const compiledEvidenceSummaries = Array.from({ length: 500 }, (_, summaryIndex) => ({
      chapter: summaryIndex === 0
        ? MATCHING_CHAPTER
        : `${summaryIndex}${'章'.repeat(130)}`,
      knowledgePoint: summaryIndex === 0
        ? MATCHING_KNOWLEDGE_POINT
        : `${summaryIndex}${'点'.repeat(130)}`,
      evidence: [{
        ...VALID_PDF_EVIDENCE,
        documentName: `${summaryIndex}${'证'.repeat(150)}.pdf`,
        snippet: '据'.repeat(700),
      }],
    }));

    expect(resolveMatchingEvidence(compiledEvidenceSummaries)).toEqual(MATCHING_FALLBACK_EVIDENCE);
  });

  it('creates a normalized lookup resolver that retains the first valid exact evidence', async () => {
    const learningCenterIndexModule = await import('../src/learning-center/ai-trainer-learning-center-index.js');
    const createEvidenceResolver = Reflect.get(
      learningCenterIndexModule,
      'createAiTrainerEvidenceResolver'
    ) as unknown;

    expect(createEvidenceResolver).toBeTypeOf('function');
    if (typeof createEvidenceResolver !== 'function') {
      return;
    }
    const resolveEvidence = createEvidenceResolver([
      {
        chapter: `  ${MATCHING_CHAPTER}  `,
        knowledgePoint: '监督   学习',
        evidence: [{ ...VALID_PDF_EVIDENCE, snippet: 'C:\\Users\\admin\\secret\\source.pdf' }],
      },
      {
        chapter: MATCHING_CHAPTER,
        knowledgePoint: '监督 学习',
        evidence: [VALID_PDF_EVIDENCE],
      },
    ]) as (chapter: string, knowledgePoint: string) => unknown;

    expect(resolveEvidence(MATCHING_CHAPTER, '监督 学习')).toEqual([VALID_PDF_EVIDENCE]);
    expect(resolveEvidence('数据采集清洗与标注', '数据清洗')).toEqual([expect.objectContaining({
      unitNumber: 8,
    })]);
  });

  it('parses compiled summaries once before learning-center knowledge-point lookups', () => {
    let firstSummaryChapterReadCount = 0;
    const firstSummary = {
      get chapter() {
        firstSummaryChapterReadCount += 1;
        return MATCHING_CHAPTER;
      },
      knowledgePoint: MATCHING_KNOWLEDGE_POINT,
      evidence: [VALID_PDF_EVIDENCE],
    };
    const compiledEvidenceSummaries = [
      firstSummary,
      {
        chapter: '数据采集清洗与标注',
        knowledgePoint: '数据清洗',
        evidence: [{ ...VALID_PDF_EVIDENCE, unitNumber: 8 }],
      },
      {
        chapter: '职业道德与法律法规',
        knowledgePoint: '职业道德',
        evidence: [{ ...VALID_PDF_EVIDENCE, unitNumber: 7 }],
      },
    ];

    const response = buildLearningCenterResponse([
      createLearningQuestionSnapshot(MATCHING_CHAPTER, MATCHING_KNOWLEDGE_POINT, 1),
      createLearningQuestionSnapshot('数据采集清洗与标注', '数据清洗', 2),
      createLearningQuestionSnapshot('职业道德与法律法规', '职业道德', 3),
    ], compiledEvidenceSummaries);

    expect(response.knowledgePoints).toHaveLength(3);
    expect(firstSummaryChapterReadCount).toBe(1);
  });

  it('keeps the legal 500-summary response evidence and serialization bounded', () => {
    const compiledEvidenceSummaries = Array.from({ length: 500 }, (_, summaryIndex) => ({
      chapter: `规模章节 ${summaryIndex}`,
      knowledgePoint: `规模知识点 ${summaryIndex}`,
      evidence: [{
        ...VALID_PDF_EVIDENCE,
        documentName: `证据-${summaryIndex}.pdf`,
        unitNumber: summaryIndex + 1,
        snippet: '通过 /api/ai/explain 获取复核证据。',
      }],
    }));
    const questions = compiledEvidenceSummaries.map((summary, summaryIndex) => (
      createLearningQuestionSnapshot(summary.chapter, summary.knowledgePoint, summaryIndex + 1)
    ));

    const response = buildLearningCenterResponse(questions, compiledEvidenceSummaries);

    expect(response.knowledgePoints).toHaveLength(500);
    expect(response.knowledgePoints.every((knowledgePoint) => (
      knowledgePoint.coursewareEvidence.length <= 2
    ))).toBe(true);
    expect(JSON.stringify(response).length).toBeLessThanOrEqual(1_000_000);
  });
});

function createLearningQuestionSnapshot(
  chapter: string,
  knowledgePoint: string,
  questionNumber: number
) {
  return {
    chapter,
    knowledgePoint,
    questionNumber,
    answeredCount: 0,
    correctCount: 0,
    mastery: null,
    wrongCount: 0,
  } as const;
}

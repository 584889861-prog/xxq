import { describe, expect, it } from 'vitest';
import {
  AI_TRAINER_LEARNING_TOPIC_DEFINITIONS,
  resolveAiTrainerEvidence,
} from '../src/learning-center/ai-trainer-learning-center-index.js';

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
      { ...VALID_PDF_EVIDENCE, sourceType: 'pdf', unitType: 'slide' },
      { ...validPptxEvidence, sourceType: 'pptx', unitType: 'page' },
    ]))).toEqual([VALID_PDF_EVIDENCE, validPptxEvidence]);
  });

  it.each([
    ['null input', null],
    ['non-array input', { evidence: [VALID_PDF_EVIDENCE] }],
    ['null summary', [null]],
    ['non-string summary fields', [{ chapter: 1, knowledgePoint: true, evidence: [VALID_PDF_EVIDENCE] }]],
    ['null evidence array', createCompiledEvidenceSummary(null)],
    ['absolute Windows path', createCompiledEvidenceSummary([{ ...VALID_PDF_EVIDENCE, documentName: 'C:\\temp\\evidence.pdf' }])],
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
    ['oversized evidence array', createCompiledEvidenceSummary(Array.from({ length: 21 }, () => VALID_PDF_EVIDENCE))],
    ['oversized summary array', Array.from({ length: 501 }, () => ({
      chapter: MATCHING_CHAPTER,
      knowledgePoint: MATCHING_KNOWLEDGE_POINT,
      evidence: [VALID_PDF_EVIDENCE],
    }))],
  ])('safely falls back for %s', (_caseName, compiledEvidenceSummaries) => {
    expect(() => resolveMatchingEvidence(compiledEvidenceSummaries)).not.toThrow();
    expect(resolveMatchingEvidence(compiledEvidenceSummaries)).toEqual([{
      documentName: AI_TRAINER_STANDARD_DOCUMENT_NAME,
      sourceType: 'pdf',
      unitType: 'page',
      unitNumber: 11,
      snippet: '第 11 页的工作要求包括算法训练、测试集、测试报告和错误案例分析。',
    }]);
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
});

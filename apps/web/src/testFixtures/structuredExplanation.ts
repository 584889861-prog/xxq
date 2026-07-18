import type { PublicStructuredQuestionExplanation } from '@xqq-study/shared';

export function createStructuredExplanation(): PublicStructuredQuestionExplanation {
  return {
    questionNumber: 1,
    contentHash: `sha256:${'c'.repeat(64)}`,
    analysisContentHash: `sha256:${'a'.repeat(64)}`,
    classification: {
      chapter: '人工智能职业道德',
      knowledgePoint: '诚实守信',
      relatedKnowledgePoints: ['可信 AI'],
      professionalTerms: ['诚实守信'],
    },
    answerDecision: {
      sourceAnswer: 'B',
      independentAnswer: 'B',
      gradingAnswer: 'B',
      status: 'confirmed',
      reason: '独立分析与原答案一致。',
    },
    explanation: {
      examPoint: '区分职业伦理原则',
      coreConclusion: '  应选择 B  ',
      reasoningSteps: ['先识别职业伦理边界', '再比较四个选项'],
      optionAnalysis: [
        { optionKey: 'D', conclusion: 'incorrect', reason: '与题干不符' },
        { optionKey: 'B', conclusion: 'correct', reason: '符合诚实守信' },
        { optionKey: 'A', conclusion: 'incorrect', reason: '属于能力要求' },
        { optionKey: 'C', conclusion: 'partially-correct', reason: '表述不完整' },
      ],
      termGlossary: [
        {
          term: '诚实守信',
          definition: '真实表达并履行承诺。',
          mechanism: '通过可验证行为建立信任。',
          boundary: '不等于公开敏感信息。',
          relatedConcepts: ['职业伦理', '可问责性'],
        },
      ],
      relatedKnowledge: ['职业伦理', '可信 AI'],
      commonMistakes: ['把技术能力当成伦理原则'],
      memoryAid: '先看是否涉及真实、承诺与信任。',
    },
    evidence: [
      {
        sourceType: '官方课件',
        title: '职业伦理课程标准',
        locator: '第 97 页',
        supportedClaim: '诚实守信属于职业伦理原则。',
        sourceUrl: 'https://www.gov.cn/official-course',
        annotatedImagePublicPath: '/question-images/ai-trainer-q001-evidence.webp',
      },
    ],
    visualExplanation: {
      kind: 'board-diagram',
      assetPublicPath: '/question-images/ai-trainer-q001-teaching.webp',
      conceptBindings: ['真实表达', '履行承诺', '信任结果'],
      generated: true,
      promptVersion: 'v1',
    },
    review: {
      authorAgent: 'author-q001',
      reviewerAgent: 'reviewer-q001',
      verdict: 'approved',
      answerConsistent: true,
      optionCoverageComplete: true,
      termDefinitionsVerified: true,
      evidenceVerified: true,
      visualSemanticsVerified: true,
      reviewedContentHash: `sha256:${'a'.repeat(64)}`,
    },
  };
}

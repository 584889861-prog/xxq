export type StructuredQuestionAnswerStatus = 'confirmed' | 'corrected' | 'ambiguous' | 'answer-error';

export type StructuredQuestionOptionConclusion =
  | 'correct'
  | 'incorrect'
  | 'partially-correct'
  | 'not-applicable';

export interface PublicStructuredQuestionExplanation {
  questionNumber: number;
  contentHash: string;
  /**
   * Canonical hash of the author analysis reviewed by the independent reviewer.
   * Older payloads can omit this anchor and must be presented as unverified.
   */
  analysisContentHash?: string;
  classification: {
    chapter: string;
    knowledgePoint: string;
    relatedKnowledgePoints: string[];
    professionalTerms: string[];
  };
  answerDecision: {
    sourceAnswer: string;
    independentAnswer: string | null;
    gradingAnswer: string | null;
    status: StructuredQuestionAnswerStatus;
    reason: string;
  };
  explanation: {
    examPoint: string;
    coreConclusion: string;
    reasoningSteps: string[];
    optionAnalysis: Array<{
      optionKey: string;
      conclusion: StructuredQuestionOptionConclusion;
      reason: string;
    }>;
    termGlossary: Array<{
      term: string;
      definition: string;
      mechanism: string;
      boundary: string;
      relatedConcepts: string[];
    }>;
    relatedKnowledge: string[];
    commonMistakes: string[];
    memoryAid: string;
  };
  evidence: Array<{
    sourceType: string;
    title: string;
    locator: string;
    supportedClaim: string;
    sourceUrl?: string;
    annotatedImagePublicPath?: string;
  }>;
  visualExplanation: {
    kind: string;
    assetPublicPath: string;
    conceptBindings: string[];
    generated: boolean;
    promptVersion: string | null;
  };
  review: {
    authorAgent: string;
    reviewerAgent: string;
    verdict: 'approved' | 'rejected' | 'needs-adjudication';
    answerConsistent: boolean;
    optionCoverageComplete: boolean;
    termDefinitionsVerified: boolean;
    evidenceVerified: boolean;
    visualSemanticsVerified: boolean;
    reviewedContentHash: string;
  };
}

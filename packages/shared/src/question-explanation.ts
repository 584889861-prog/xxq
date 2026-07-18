export type StructuredQuestionAnswerStatus = 'confirmed' | 'corrected' | 'ambiguous' | 'answer-error';

export type StructuredQuestionOptionConclusion =
  | 'correct'
  | 'incorrect'
  | 'partially-correct'
  | 'not-applicable';

export interface PublicStructuredQuestionExplanation {
  questionNumber: number;
  contentHash: string;
  classification: {
    chapter: string;
    knowledgePoint: string;
    relatedKnowledgePoints: string[];
    professionalTerms: string[];
  };
  answerDecision: {
    sourceAnswer: string;
    gradingAnswer: string | null;
    status: StructuredQuestionAnswerStatus;
    reason: string;
    selectionCaveat?: string | null;
  };
  explanation: {
    examPoint: string;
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
}

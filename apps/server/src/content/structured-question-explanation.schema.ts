import { z } from 'zod';

const SHA256_PATTERN = /^sha256:[a-f0-9]{64}$/u;
const ANSWER_PATTERN = /^[A-Z]+$/u;
const OPTION_KEY_PATTERN = /^[A-Z]$/u;
const AGENT_IDENTITY_PATTERN = /^[a-z]+:[a-z0-9][a-z0-9._/-]*$/u;
const TEACHING_IMAGE_PUBLIC_PATH_PATTERN = /^\/question-images\/[A-Za-z0-9][A-Za-z0-9._-]*\.webp$/u;
const ANNOTATED_IMAGE_PUBLIC_PATH_PATTERN = /^\/question-images\/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:jpe?g|png|webp)$/u;
const UNSAFE_TEXT_PATTERN = /(?:<[^>]+>|javascript\s*:|data\s*:\s*text\/html|[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F])/iu;

const sha256Schema = z.string().regex(SHA256_PATTERN);
const answerSchema = z.string().min(1).max(10).regex(ANSWER_PATTERN);
const nullableAnswerSchema = answerSchema.nullable();
const safeTextSchema = z.string().min(1).max(20_000).refine(
  (value) => !UNSAFE_TEXT_PATTERN.test(value),
  'unsafe structured explanation content',
);
const shortSafeTextSchema = z.string().min(1).max(2_000).refine(
  (value) => !UNSAFE_TEXT_PATTERN.test(value),
  'unsafe structured explanation content',
);
const agentIdentitySchema = z.string().min(5).max(160).regex(AGENT_IDENTITY_PATTERN);

const safeSourceUrlSchema = z.string().max(2_000).refine((value) => {
  try {
    const parsedUrl = new URL(value);
    return parsedUrl.protocol === 'https:'
      && parsedUrl.hostname.length > 0
      && parsedUrl.username.length === 0
      && parsedUrl.password.length === 0;
  } catch {
    return false;
  }
}, 'unsafe source url');

const classificationSchema = z.object({
  chapter: shortSafeTextSchema,
  knowledgePoint: shortSafeTextSchema,
  secondaryChapter: shortSafeTextSchema.nullable(),
  difficulty: z.enum(['容易', '中等', '困难']),
  tags: z.array(shortSafeTextSchema).min(1).max(12),
  relatedKnowledgePoints: z.array(shortSafeTextSchema).min(1).max(12),
  professionalTerms: z.array(shortSafeTextSchema).min(1).max(16),
}).strict();

const optionAnalysisSchema = z.object({
  optionKey: z.string().regex(OPTION_KEY_PATTERN),
  conclusion: z.enum(['correct', 'incorrect', 'partially-correct', 'not-applicable']),
  reason: safeTextSchema,
}).strict();

const termGlossarySchema = z.object({
  term: shortSafeTextSchema,
  definition: safeTextSchema,
  mechanism: safeTextSchema,
  boundary: safeTextSchema,
  relatedConcepts: z.array(shortSafeTextSchema).min(1).max(12),
}).strict();

const explanationSchema = z.object({
  examPoint: safeTextSchema,
  coreConclusion: safeTextSchema,
  reasoningSteps: z.array(safeTextSchema).min(2).max(12),
  optionAnalysis: z.array(optionAnalysisSchema).min(2).max(10).superRefine((items, context) => {
    if (new Set(items.map((item) => item.optionKey)).size !== items.length) {
      context.addIssue({ code: z.ZodIssueCode.custom, message: 'option analysis contains duplicates' });
    }
  }),
  termGlossary: z.array(termGlossarySchema).min(1).max(16),
  relatedKnowledge: z.array(shortSafeTextSchema).min(1).max(12),
  commonMistakes: z.array(safeTextSchema).min(1).max(12),
  memoryAid: safeTextSchema,
}).strict();

const evidenceSchema = z.object({
  sourceType: shortSafeTextSchema,
  title: shortSafeTextSchema,
  locator: shortSafeTextSchema,
  supportedClaim: safeTextSchema,
  sourceUrl: safeSourceUrlSchema.optional(),
  annotatedImagePublicPath: z.string()
    .regex(ANNOTATED_IMAGE_PUBLIC_PATH_PATTERN, 'unsafe annotated image path')
    .optional(),
}).strict();

const visualExplanationSchema = z.object({
  kind: shortSafeTextSchema,
  assetPublicPath: z.string().regex(
    TEACHING_IMAGE_PUBLIC_PATH_PATTERN,
    'unsafe teaching image path',
  ),
  assetSha256: sha256Schema,
  conceptBindings: z.array(shortSafeTextSchema).min(1).max(12),
  generated: z.boolean(),
  promptVersion: shortSafeTextSchema.nullable(),
}).strict();

const reviewSchema = z.object({
  authorAgent: agentIdentitySchema,
  reviewerAgent: agentIdentitySchema,
  adjudicatorAgent: agentIdentitySchema.nullable(),
  verdict: z.enum(['approved', 'rejected', 'needs-adjudication']),
  answerConsistent: z.boolean(),
  optionCoverageComplete: z.boolean(),
  termDefinitionsVerified: z.boolean(),
  evidenceVerified: z.boolean(),
  visualSemanticsVerified: z.boolean(),
  reviewedContentHash: sha256Schema,
}).strict();

export const COMPILED_STRUCTURED_QUESTION_EXPLANATION_SCHEMA = z.object({
  questionNumber: z.number().int().positive(),
  inputContentHash: sha256Schema,
  contentHash: sha256Schema,
  analysisContentHash: sha256Schema.optional(),
  gradingEligible: z.boolean(),
  classification: classificationSchema,
  answerDecision: z.object({
    sourceAnswer: answerSchema,
    independentAnswer: nullableAnswerSchema,
    gradingAnswer: nullableAnswerSchema,
    status: z.enum(['confirmed', 'corrected', 'ambiguous', 'answer-error']),
    reason: safeTextSchema,
    selectionCaveat: safeTextSchema.nullable().optional(),
  }).strict(),
  explanation: explanationSchema,
  evidence: z.array(evidenceSchema).min(1).max(12),
  visualExplanation: visualExplanationSchema,
  review: reviewSchema,
}).strict();

export const COMPILED_STRUCTURED_QUESTION_EXPLANATION_INDEX_SCHEMA = z.object({
  schemaVersion: z.literal(1),
  examId: z.number().int().positive(),
  generatedFromResolvedAt: z.string().min(1).nullable(),
  questionCount: z.number().int().nonnegative(),
  contentAggregateHash: sha256Schema,
  questions: z.array(COMPILED_STRUCTURED_QUESTION_EXPLANATION_SCHEMA),
}).strict();

export type CompiledStructuredQuestionExplanation = z.infer<
  typeof COMPILED_STRUCTURED_QUESTION_EXPLANATION_SCHEMA
>;

export type CompiledStructuredQuestionExplanationIndex = z.infer<
  typeof COMPILED_STRUCTURED_QUESTION_EXPLANATION_INDEX_SCHEMA
>;

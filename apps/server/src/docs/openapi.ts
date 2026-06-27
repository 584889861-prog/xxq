import { OpenAPIRegistry, OpenApiGeneratorV3, extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import type { ResponseConfig, RouteConfig, ZodRequestBody } from '@asteasolutions/zod-to-openapi';
import type { OpenAPIObject } from 'openapi3-ts/oas30';
import { z, type ZodTypeAny } from 'zod';
import { SESSION_COOKIE_NAME } from '../middleware/auth.js';
import { AI_EXPLAIN_SCHEMA, AI_MEMORY_SCHEMA, AI_QUESTION_SCHEMA, AI_SUMMARY_SCHEMA } from '../schemas/ai.schema.js';
import { LOGIN_SCHEMA } from '../schemas/auth.schema.js';
import { CONTENT_SCHEMA } from '../schemas/common.schema.js';
import { CREATE_EXAM_SCHEMA, SUBMIT_EXAM_SCHEMA } from '../schemas/exam.schema.js';
import { CREATE_PRACTICE_SCHEMA, SUBMIT_ANSWER_SCHEMA } from '../schemas/practice.schema.js';
import { GPT_QUESTION_IMAGES_QUERY_SCHEMA, SEARCH_QUESTIONS_SCHEMA, UPDATE_QUESTION_SCHEMA, UPDATE_STATE_SCHEMA } from '../schemas/question.schema.js';
import { AI_STUDY_PLAN_SCHEMA, STUDY_PLAN_SCHEMA } from '../schemas/study-plan.schema.js';

extendZodWithOpenApi(z);

const API_TITLE = '小七巧刷题后端 API';
const API_VERSION = '0.1.0';
const JSON_MEDIA_TYPE = 'application/json';
const SSE_MEDIA_TYPE = 'text/event-stream';

const TAGS = {
  system: 'System',
  auth: 'Auth',
  config: 'Config',
  questions: 'Questions',
  learningCenter: 'LearningCenter',
  practice: 'Practice',
  exams: 'Exams',
  stats: 'Stats',
  studyPlan: 'StudyPlan',
  ai: 'AI',
  gpt: 'GPT',
} as const;

const SESSION_SECURITY = [{ SessionCookie: [] as string[] }];

export function createOpenApiDocument(): OpenAPIObject {
  const registry = new OpenAPIRegistry();
  registry.registerComponent('securitySchemes', 'SessionCookie', {
    type: 'apiKey',
    in: 'cookie',
    name: SESSION_COOKIE_NAME,
    description: '登录成功后由服务端写入的会话 Cookie。',
  });

  const schemas = registerSchemas(registry);
  registerSystemPaths(registry, schemas);
  registerAuthPaths(registry, schemas);
  registerQuestionPaths(registry, schemas);
  registerLearningCenterPaths(registry, schemas);
  registerPracticePaths(registry, schemas);
  registerExamPaths(registry, schemas);
  registerStatsPaths(registry, schemas);
  registerStudyPlanPaths(registry, schemas);
  registerGptPaths(registry, schemas);
  registerAiPaths(registry, schemas);

  const generator = new OpenApiGeneratorV3(registry.definitions);
  return generator.generateDocument({
    openapi: '3.0.0',
    info: {
      title: API_TITLE,
      version: API_VERSION,
    },
    servers: [{ url: '/' }],
    tags: Object.values(TAGS).map((name) => ({ name })),
    security: SESSION_SECURITY,
  });
}

function registerSchemas(registry: OpenAPIRegistry) {
  const unknownObjectSchema = z.object({}).passthrough();
  const userSchema = registry.register('User', z.object({
    id: z.number().int().positive(),
    username: z.string(),
  }));
  const questionStateSchema = registry.register('QuestionState', z.object({
    questionId: z.number().int().positive(),
    isFavorite: z.boolean(),
    isImportant: z.boolean(),
    mastery: z.enum(['掌握', '模糊', '不会']).nullable(),
    reviewLevel: z.number().int().min(0),
    nextReviewAt: z.string().nullable(),
    wrongCount: z.number().int().min(0).openapi({
      description: '当前未解决的连续错误次数；答对后会重置为 0，不代表历史累计错答次数。',
    }),
    correctCount: z.number().int().min(0),
    answeredCount: z.number().int().min(0),
    lastAnsweredAt: z.string().nullable(),
  }));
  const messageSchema = registry.register('MessageResponse', z.object({
    message: z.string(),
  }));
  const validationErrorSchema = registry.register('ValidationErrorResponse', z.object({
    message: z.string(),
    issues: z.array(unknownObjectSchema).optional(),
  }));
  const weakTrainingRecommendationSchema = registry.register('WeakTrainingRecommendation', z.object({
    key: z.string(),
    kind: z.enum(['chapter', 'type', 'knowledgePoint', 'wrongReview']),
    title: z.string(),
    target: z.string(),
    correctRate: z.number().int().min(0).max(100),
    wrongCount: z.number().int().min(0),
    answeredCount: z.number().int().min(0),
    recommendedCount: z.number().int().min(0),
    reason: z.string(),
    actionMode: z.string(),
    actionExtra: unknownObjectSchema,
  }));

  return {
    aiExplainRequest: registry.register('AiExplainRequest', AI_EXPLAIN_SCHEMA),
    aiMemoryRequest: registry.register('AiMemoryRequest', AI_MEMORY_SCHEMA),
    aiQuestionRequest: registry.register('AiQuestionRequest', AI_QUESTION_SCHEMA),
    aiStudyPlanRequest: registry.register('AiStudyPlanRequest', AI_STUDY_PLAN_SCHEMA),
    aiSummaryRequest: registry.register('AiSummaryRequest', AI_SUMMARY_SCHEMA),
    answerRequest: registry.register('SubmitPracticeAnswerRequest', SUBMIT_ANSWER_SCHEMA),
    categoriesResponse: registry.register('CategoriesResponse', z.object({}).passthrough()),
    configResponse: registry.register('PublicConfigResponse', z.object({}).passthrough()),
    contentRequest: registry.register('ContentRequest', CONTENT_SCHEMA),
    createExamRequest: registry.register('CreateExamRequest', CREATE_EXAM_SCHEMA),
    createPracticeRequest: registry.register('CreatePracticeRequest', CREATE_PRACTICE_SCHEMA),
    errorResponse: messageSchema,
    examQuestionsResponse: registry.register('ExamQuestionsResponse', z.object({
      questions: z.array(unknownObjectSchema),
    })),
    examResponse: registry.register('CreateExamResponse', z.object({
      exam: unknownObjectSchema,
      questions: z.array(unknownObjectSchema),
    })),
    healthResponse: registry.register('HealthResponse', z.object({
      status: z.enum(['ok', 'degraded', 'error']),
      uptime: z.number().optional(),
      uptimeSeconds: z.number().optional(),
      timestamp: z.string(),
      pool: unknownObjectSchema.optional(),
    }).passthrough()),
    interactionResponse: registry.register('QuestionInteractionResponse', z.object({
      note: unknownObjectSchema.optional(),
      feedback: unknownObjectSchema.optional(),
      comment: unknownObjectSchema.optional(),
    }).passthrough()),
    interactionsResponse: registry.register('QuestionInteractionsResponse', z.object({
      notes: z.array(unknownObjectSchema),
      feedback: z.array(unknownObjectSchema),
      comments: z.array(unknownObjectSchema),
    })),
    loginRequest: registry.register('LoginRequest', LOGIN_SCHEMA),
    learningCenterResponse: registry.register('LearningCenterResponse', z.object({
      overview: unknownObjectSchema,
      topics: z.array(unknownObjectSchema),
      knowledgePoints: z.array(unknownObjectSchema),
      sourceSummary: unknownObjectSchema,
    })),
    okResponse: registry.register('OkResponse', z.object({ ok: z.boolean() })),
    gptQuestionImagesQuery: registry.register('GptQuestionImagesQuery', GPT_QUESTION_IMAGES_QUERY_SCHEMA),
    gptQuestionImagesResponse: registry.register('GptQuestionImagesResponse', z.object({
      questionId: z.number().int().positive().openapi({ description: '题目 ID。' }),
      questionNumber: z.number().int().positive().openapi({ description: '题号。' }),
      images: z.array(z.object({
        field: z.string().openapi({ description: '图片归属字段，例如 questionHtml、answerHtml、explanationHtml 或 option:A。' }),
        fileName: z.string().openapi({ description: '题图文件名。' }),
        publicPath: z.string().openapi({ description: '站内公开图片路径。' }),
        url: z.string().url().openapi({ description: 'GPT 可直接读取的绝对图片 URL。' }),
      })),
    })),
    questionListResponse: registry.register('QuestionListResponse', z.object({
      questions: z.array(unknownObjectSchema),
    })),
    questionResponse: registry.register('QuestionResponse', z.object({
      question: unknownObjectSchema,
    })),
    questionStateResponse: registry.register('QuestionStateResponse', z.object({
      state: questionStateSchema,
    })),
    searchQuestionsQuery: registry.register('SearchQuestionsQuery', SEARCH_QUESTIONS_SCHEMA),
    statsResponse: registry.register('StatsResponse', z.object({
      totalAnswered: z.number().int().min(0).openapi({ description: '历史答题记录总次数。' }),
      answeredQuestionCount: z.number().int().min(0).openapi({ description: '至少答过一次的去重题目数。' }),
      correctAnswerCount: z.number().int().min(0).openapi({ description: '历史答对次数。' }),
      historicalWrongAnswerCount: z.number().int().min(0).openapi({ description: '历史答错次数。' }),
      unresolvedWrongCount: z.number().int().min(0).openapi({ description: '当前仍在错题本中的待解决题目数。' }),
      correctRate: z.number().int().min(0).max(100),
      wrongCount: z.number().int().min(0).openapi({ description: '兼容字段，等同于 unresolvedWrongCount。' }),
      favoriteCount: z.number().int().min(0),
      todayAnswered: z.number().int().min(0),
      averageElapsedSeconds: z.number().int().min(0),
      dailyAnswerTrend: z.array(unknownObjectSchema),
      chapterAccuracy: z.array(unknownObjectSchema),
      knowledgePointMastery: z.array(unknownObjectSchema),
      weakKnowledgePoints: z.array(unknownObjectSchema),
      weakTrainingRecommendations: z.array(weakTrainingRecommendationSchema),
      examTrend: z.array(unknownObjectSchema),
      examRankingSummary: unknownObjectSchema,
      highFrequencyWrongCount: z.number().int().min(0),
      streakDays: z.number().int().min(0),
      progressPercent: z.number().int().min(0).max(100),
    })),
    studyPlanResponse: registry.register('StudyPlanResponse', z.object({
      plan: unknownObjectSchema.nullable(),
    })),
    studyPlanTaskResponse: registry.register('TodayStudyTaskResponse', z.object({
      task: unknownObjectSchema.openapi({
        description: '今日学习任务，包含防遗忘提醒 forgettingReminderPlan、考前冲刺计划 sprintPlan、补任务计划 catchUpPlan、学习闭环步骤和阶段建议。',
      }),
    })),
    studyPlanUpsertRequest: registry.register('StudyPlanUpsertRequest', STUDY_PLAN_SCHEMA),
    submitExamRequest: registry.register('SubmitExamRequest', SUBMIT_EXAM_SCHEMA),
    submitExamResponse: registry.register('SubmitExamResponse', z.object({
      report: unknownObjectSchema,
    })),
    submitPracticeAnswerResponse: registry.register('SubmitPracticeAnswerResponse', z.object({
      result: unknownObjectSchema,
      question: unknownObjectSchema,
      state: questionStateSchema,
    })),
    updateQuestionRequest: registry.register('UpdateQuestionRequest', UPDATE_QUESTION_SCHEMA),
    updateQuestionStateRequest: registry.register('UpdateQuestionStateRequest', UPDATE_STATE_SCHEMA),
    userResponse: registry.register('UserResponse', z.object({
      user: userSchema,
    })),
    validationErrorResponse: validationErrorSchema,
    textContentResponse: registry.register('TextContentResponse', z.object({
      content: z.string(),
    })),
    similarQuestionResponse: registry.register('SimilarQuestionResponse', z.object({
      question: unknownObjectSchema,
    })),
  };
}

function registerSystemPaths(registry: OpenAPIRegistry, schemas: ReturnType<typeof registerSchemas>): void {
  registerPublicPath(registry, {
    method: 'get',
    path: '/health',
    tags: [TAGS.system],
    summary: '服务健康检查',
    responses: {
      200: jsonResponse('服务正常', schemas.healthResponse),
    },
  });
  registerPublicPath(registry, {
    method: 'get',
    path: '/health/db',
    tags: [TAGS.system],
    summary: '数据库健康检查',
    responses: {
      200: jsonResponse('数据库连接正常', schemas.healthResponse),
      503: jsonResponse('数据库不可用或连接池降级', schemas.healthResponse),
    },
  });
  registerPublicPath(registry, {
    method: 'get',
    path: '/api/config',
    tags: [TAGS.config],
    summary: '获取前端公开配置',
    responses: {
      200: jsonResponse('公开配置', schemas.configResponse),
    },
  });
}

function registerAuthPaths(registry: OpenAPIRegistry, schemas: ReturnType<typeof registerSchemas>): void {
  registerPublicPath(registry, {
    method: 'post',
    path: '/api/auth/login',
    tags: [TAGS.auth],
    summary: '登录',
    request: {
      body: jsonRequest(schemas.loginRequest),
    },
    responses: {
      200: jsonResponse('登录成功', schemas.userResponse),
      400: jsonResponse('参数校验失败', schemas.validationErrorResponse),
      401: jsonResponse('用户名或密码错误', schemas.errorResponse),
    },
  });
  registerProtectedPath(registry, {
    method: 'post',
    path: '/api/auth/logout',
    tags: [TAGS.auth],
    summary: '退出登录',
    responses: {
      200: jsonResponse('退出成功', schemas.okResponse),
      401: jsonResponse('未登录', schemas.errorResponse),
    },
  });
  registerProtectedPath(registry, {
    method: 'get',
    path: '/api/auth/me',
    tags: [TAGS.auth],
    summary: '获取当前登录用户',
    responses: {
      200: jsonResponse('当前用户', schemas.userResponse),
      401: jsonResponse('未登录', schemas.errorResponse),
    },
  });
}

function registerQuestionPaths(registry: OpenAPIRegistry, schemas: ReturnType<typeof registerSchemas>): void {
  registerProtectedPath(registry, {
    method: 'get',
    path: '/api/banks/{bankId}/categories',
    tags: [TAGS.questions],
    summary: '获取题库分类',
    request: { params: z.object({ bankId: z.string().min(1) }) },
    responses: {
      200: jsonResponse('题库分类', schemas.categoriesResponse),
      401: jsonResponse('未登录', schemas.errorResponse),
    },
  });
  registerProtectedPath(registry, {
    method: 'get',
    path: '/api/questions',
    tags: [TAGS.questions],
    summary: '搜索题目',
    request: { query: schemas.searchQuestionsQuery },
    responses: {
      200: jsonResponse('题目列表', schemas.questionListResponse),
      400: jsonResponse('参数校验失败', schemas.validationErrorResponse),
      401: jsonResponse('未登录', schemas.errorResponse),
    },
  });
  registerProtectedPath(registry, {
    method: 'get',
    path: '/api/questions/{id}',
    tags: [TAGS.questions],
    summary: '获取题目详情',
    request: { params: idParamsSchema() },
    responses: questionEntityResponses(schemas),
  });
  registerProtectedPath(registry, {
    method: 'patch',
    path: '/api/questions/{id}',
    tags: [TAGS.questions],
    summary: '更新题目内容和元数据',
    request: {
      params: idParamsSchema(),
      body: jsonRequest(schemas.updateQuestionRequest),
    },
    responses: questionEntityResponses(schemas),
  });
  registerProtectedPath(registry, {
    method: 'patch',
    path: '/api/questions/{id}/state',
    tags: [TAGS.questions],
    summary: '更新题目学习状态',
    request: {
      params: idParamsSchema(),
      body: jsonRequest(schemas.updateQuestionStateRequest),
    },
    responses: {
      200: jsonResponse('更新后的学习状态', schemas.questionStateResponse),
      400: jsonResponse('参数校验失败', schemas.validationErrorResponse),
      401: jsonResponse('未登录', schemas.errorResponse),
      404: jsonResponse('题目不存在', schemas.errorResponse),
    },
  });

  for (const route of [
    { path: '/api/questions/{id}/notes', summary: '新增题目笔记' },
    { path: '/api/questions/{id}/feedback', summary: '提交题目反馈' },
    { path: '/api/questions/{id}/comments', summary: '新增题目评论' },
  ]) {
    registerProtectedPath(registry, {
      method: 'post',
      path: route.path,
      tags: [TAGS.questions],
      summary: route.summary,
      request: {
        params: idParamsSchema(),
        body: jsonRequest(schemas.contentRequest),
      },
      responses: {
        200: jsonResponse('写入成功', schemas.interactionResponse),
        400: jsonResponse('参数校验失败', schemas.validationErrorResponse),
        401: jsonResponse('未登录', schemas.errorResponse),
        404: jsonResponse('题目不存在', schemas.errorResponse),
      },
    });
  }

  registerProtectedPath(registry, {
    method: 'get',
    path: '/api/questions/{id}/interactions',
    tags: [TAGS.questions],
    summary: '获取题目笔记、反馈和评论',
    request: { params: idParamsSchema() },
    responses: {
      200: jsonResponse('交互记录', schemas.interactionsResponse),
      401: jsonResponse('未登录', schemas.errorResponse),
    },
  });
}

function registerLearningCenterPaths(registry: OpenAPIRegistry, schemas: ReturnType<typeof registerSchemas>): void {
  registerProtectedPath(registry, {
    method: 'get',
    path: '/api/learning-center',
    tags: [TAGS.learningCenter],
    summary: '获取课件知识点学习中心',
    responses: {
      200: jsonResponse('学习中心知识点、占比和训练入口', schemas.learningCenterResponse),
      401: jsonResponse('未登录', schemas.errorResponse),
    },
  });
}

function registerPracticePaths(registry: OpenAPIRegistry, schemas: ReturnType<typeof registerSchemas>): void {
  registerProtectedPath(registry, {
    method: 'post',
    path: '/api/practice/sessions',
    tags: [TAGS.practice],
    summary: '创建练习会话',
    request: { body: jsonRequest(schemas.createPracticeRequest) },
    responses: {
      200: jsonResponse('练习会话和本组题目', z.object({
        session: z.object({}).passthrough(),
        questions: z.array(z.object({}).passthrough()),
      })),
      400: jsonResponse('参数校验失败', schemas.validationErrorResponse),
      401: jsonResponse('未登录', schemas.errorResponse),
    },
  });
  registerProtectedPath(registry, {
    method: 'get',
    path: '/api/practice/sessions/{id}/questions',
    tags: [TAGS.practice],
    summary: '获取练习会话题目',
    request: { params: idParamsSchema() },
    responses: {
      200: jsonResponse('题目列表', schemas.questionListResponse),
      401: jsonResponse('未登录', schemas.errorResponse),
    },
  });
  registerProtectedPath(registry, {
    method: 'post',
    path: '/api/practice/sessions/{id}/answers',
    tags: [TAGS.practice],
    summary: '提交练习答案',
    request: {
      params: idParamsSchema(),
      body: jsonRequest(schemas.answerRequest),
    },
    responses: {
      200: jsonResponse('判题结果', schemas.submitPracticeAnswerResponse),
      400: jsonResponse('参数校验失败', schemas.validationErrorResponse),
      401: jsonResponse('未登录', schemas.errorResponse),
    },
  });
}

function registerExamPaths(registry: OpenAPIRegistry, schemas: ReturnType<typeof registerSchemas>): void {
  registerProtectedPath(registry, {
    method: 'post',
    path: '/api/exams',
    tags: [TAGS.exams],
    summary: '创建模拟考试',
    request: { body: jsonRequest(schemas.createExamRequest) },
    responses: {
      200: jsonResponse('考试会话和题目', schemas.examResponse),
      400: jsonResponse('参数校验失败', schemas.validationErrorResponse),
      401: jsonResponse('未登录', schemas.errorResponse),
    },
  });
  registerProtectedPath(registry, {
    method: 'get',
    path: '/api/exams/{id}/questions',
    tags: [TAGS.exams],
    summary: '获取考试题目',
    request: { params: idParamsSchema() },
    responses: {
      200: jsonResponse('考试题目', schemas.examQuestionsResponse),
      401: jsonResponse('未登录', schemas.errorResponse),
    },
  });
  registerProtectedPath(registry, {
    method: 'post',
    path: '/api/exams/{id}/submit',
    tags: [TAGS.exams],
    summary: '提交考试',
    request: {
      params: idParamsSchema(),
      body: jsonRequest(schemas.submitExamRequest),
    },
    responses: {
      200: jsonResponse('考试报告', schemas.submitExamResponse),
      400: jsonResponse('参数校验失败', schemas.validationErrorResponse),
      401: jsonResponse('未登录', schemas.errorResponse),
      409: jsonResponse('考试已提交', schemas.errorResponse),
    },
  });
}

function registerStatsPaths(registry: OpenAPIRegistry, schemas: ReturnType<typeof registerSchemas>): void {
  registerProtectedPath(registry, {
    method: 'get',
    path: '/api/stats/overview',
    tags: [TAGS.stats],
    summary: '获取学习统计概览',
    responses: {
      200: jsonResponse('统计概览', schemas.statsResponse),
      401: jsonResponse('未登录', schemas.errorResponse),
    },
  });
}

function registerStudyPlanPaths(registry: OpenAPIRegistry, schemas: ReturnType<typeof registerSchemas>): void {
  registerProtectedPath(registry, {
    method: 'put',
    path: '/api/study-plan',
    tags: [TAGS.studyPlan],
    summary: '保存学习计划',
    request: { body: jsonRequest(schemas.studyPlanUpsertRequest) },
    responses: {
      200: jsonResponse('学习计划', schemas.studyPlanResponse),
      400: jsonResponse('参数校验失败', schemas.validationErrorResponse),
      401: jsonResponse('未登录', schemas.errorResponse),
    },
  });
  registerProtectedPath(registry, {
    method: 'get',
    path: '/api/study-plan',
    tags: [TAGS.studyPlan],
    summary: '获取学习计划',
    responses: {
      200: jsonResponse('学习计划', schemas.studyPlanResponse),
      401: jsonResponse('未登录', schemas.errorResponse),
    },
  });
  registerProtectedPath(registry, {
    method: 'get',
    path: '/api/study-plan/today',
    tags: [TAGS.studyPlan],
    summary: '获取今日学习任务',
    responses: {
      200: jsonResponse('今日任务', schemas.studyPlanTaskResponse),
      401: jsonResponse('未登录', schemas.errorResponse),
    },
  });
}

function registerGptPaths(registry: OpenAPIRegistry, schemas: ReturnType<typeof registerSchemas>): void {
  registerPublicPath(registry, {
    method: 'get',
    path: '/api/gpt/question-images',
    tags: [TAGS.gpt],
    summary: '获取题目图片 URL',
    description: '公开只读接口，按题目 ID 返回该题关联图片的绝对 URL，供 GPT 工具调用。',
    request: { query: schemas.gptQuestionImagesQuery },
    responses: {
      200: jsonResponse('题目图片 URL 列表', schemas.gptQuestionImagesResponse),
      400: jsonResponse('参数校验失败', schemas.validationErrorResponse),
      404: jsonResponse('题目不存在', schemas.errorResponse),
    },
  });
}

function registerAiPaths(registry: OpenAPIRegistry, schemas: ReturnType<typeof registerSchemas>): void {
  const aiRequestRoutes: Array<{
    path: string;
    summary: string;
    requestSchema?: ZodTypeAny;
    responseSchema: ZodTypeAny;
    stream?: boolean;
  }> = [
    { path: '/api/ai/explain', summary: 'AI 讲解题目', requestSchema: schemas.aiExplainRequest, responseSchema: schemas.textContentResponse },
    { path: '/api/ai/explain/stream', summary: 'AI 流式讲解题目', requestSchema: schemas.aiExplainRequest, responseSchema: z.string(), stream: true },
    { path: '/api/ai/similar', summary: 'AI 生成类似题', requestSchema: schemas.aiQuestionRequest, responseSchema: schemas.similarQuestionResponse },
    { path: '/api/ai/memory', summary: 'AI 生成记忆辅助', requestSchema: schemas.aiMemoryRequest, responseSchema: schemas.textContentResponse },
    { path: '/api/ai/memory/stream', summary: 'AI 流式生成记忆辅助', requestSchema: schemas.aiMemoryRequest, responseSchema: z.string(), stream: true },
    { path: '/api/ai/summary', summary: 'AI 章节总结', requestSchema: schemas.aiSummaryRequest, responseSchema: schemas.textContentResponse },
    { path: '/api/ai/summary/stream', summary: 'AI 流式章节总结', requestSchema: schemas.aiSummaryRequest, responseSchema: z.string(), stream: true },
    { path: '/api/ai/mistakes', summary: 'AI 错因分析', responseSchema: schemas.textContentResponse },
    { path: '/api/ai/mistakes/stream', summary: 'AI 流式错因分析', responseSchema: z.string(), stream: true },
    { path: '/api/ai/study-plan', summary: 'AI 生成复习计划', requestSchema: schemas.aiStudyPlanRequest, responseSchema: schemas.textContentResponse },
    { path: '/api/ai/study-plan/stream', summary: 'AI 流式生成复习计划', requestSchema: schemas.aiStudyPlanRequest, responseSchema: z.string(), stream: true },
  ];

  for (const route of aiRequestRoutes) {
    registerProtectedPath(registry, {
      method: 'post',
      path: route.path,
      tags: [TAGS.ai],
      summary: route.summary,
      request: route.requestSchema ? { body: jsonRequest(route.requestSchema) } : undefined,
      responses: {
        200: route.stream
          ? textStreamResponse('Server-Sent Events 文本流', route.responseSchema)
          : jsonResponse('AI 响应', route.responseSchema),
        400: jsonResponse('参数校验失败', schemas.validationErrorResponse),
        401: jsonResponse('未登录', schemas.errorResponse),
        404: jsonResponse('题目不存在', schemas.errorResponse),
      },
    });
  }
}

function registerPublicPath(registry: OpenAPIRegistry, route: RouteConfig): void {
  registry.registerPath({
    security: [],
    ...route,
  });
}

function registerProtectedPath(registry: OpenAPIRegistry, route: RouteConfig): void {
  registry.registerPath({
    security: SESSION_SECURITY,
    ...route,
  });
}

function questionEntityResponses(schemas: ReturnType<typeof registerSchemas>): RouteConfig['responses'] {
  return {
    200: jsonResponse('题目详情', schemas.questionResponse),
    400: jsonResponse('参数校验失败', schemas.validationErrorResponse),
    401: jsonResponse('未登录', schemas.errorResponse),
    404: jsonResponse('题目不存在', schemas.errorResponse),
  };
}

function idParamsSchema() {
  return z.object({
    id: z.number().int().positive(),
  });
}

function jsonRequest(schema: ZodTypeAny): ZodRequestBody {
  return {
    required: true,
    content: {
      [JSON_MEDIA_TYPE]: { schema },
    },
  };
}

function jsonResponse(description: string, schema: ZodTypeAny): ResponseConfig {
  return {
    description,
    content: {
      [JSON_MEDIA_TYPE]: { schema },
    },
  };
}

function textStreamResponse(description: string, schema: ZodTypeAny): ResponseConfig {
  return {
    description,
    content: {
      [SSE_MEDIA_TYPE]: { schema },
    },
  };
}

import { Router, type Request } from 'express';
import { ACTIVE_PRODUCT_CONTEXT } from '@xqq-study/shared';
import { BadRequestError, NotFoundError } from '../core/errors.js';
import type { QuestionImage } from '../core/types.js';
import { logger } from '../infra/logger.js';
import { validateQuery } from '../middleware/validate.js';
import { GPT_QUESTION_IMAGES_QUERY_SCHEMA } from '../schemas/question.schema.js';
import type { RouteDependencies } from './types.js';
import type { QuestionBankScope } from '../db/repository.js';

const PUBLIC_QUESTION_USER_ID = 1;
const QUESTION_IMAGE_PUBLIC_PATH_PATTERN = /^\/question-images\/(?<fileName>[^/\\]+)$/u;
const GPT_OPENAPI_VERSION = '3.1.0';
const GPT_ACTION_SCHEMA_VERSION = 'v1.0.0';
const GPT_QUESTION_IMAGES_OPERATION_ID = 'GetQuestionImages';
const ACTIVE_QUESTION_BANK_SCOPE = {
  questionBankExamId: ACTIVE_PRODUCT_CONTEXT.questionBankExamId,
} satisfies QuestionBankScope;

export function createGptRouter(input: RouteDependencies) {
  const router = Router();

  router.get('/openapi.json', (request, response) => {
    response.json(createGptOpenApiDocument(request));
  });

  router.get('/question-images', validateQuery(GPT_QUESTION_IMAGES_QUERY_SCHEMA), async (request, response) => {
    const { questionId } = response.locals.query;
    const question = await input.repository.getQuestion(PUBLIC_QUESTION_USER_ID, questionId, ACTIVE_QUESTION_BANK_SCOPE);
    if (!question) {
      throw new NotFoundError('题目不存在');
    }

    response.json({
      questionId: question.id,
      questionNumber: question.questionNumber,
      images: question.images
        .map((image) => serializeQuestionImageForGpt(request, question.id, image))
        .filter((image): image is NonNullable<typeof image> => Boolean(image)),
    });
  });

  return router;
}

function createGptOpenApiDocument(request: Request) {
  return {
    openapi: GPT_OPENAPI_VERSION,
    info: {
      title: '小七巧题目图片接口',
      description: '按题目 ID 获取题目关联图片 URL，供 GPT 工具调用。',
      version: GPT_ACTION_SCHEMA_VERSION,
    },
    servers: [
      {
        url: createRequestOrigin(request),
      },
    ],
    paths: {
      '/api/gpt/question-images': {
        get: {
          description: 'Get image URLs for a specific question.',
          operationId: GPT_QUESTION_IMAGES_OPERATION_ID,
          parameters: [
            {
              name: 'questionId',
              in: 'query',
              description: 'The question ID to retrieve images for.',
              required: true,
              schema: {
                type: 'integer',
                minimum: 1,
              },
            },
          ],
          responses: {
            200: {
              description: 'Question image URLs.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      questionId: { type: 'integer', minimum: 1 },
                      questionNumber: { type: 'integer', minimum: 1 },
                      images: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            field: { type: 'string' },
                            fileName: { type: 'string' },
                            publicPath: { type: 'string' },
                            url: { type: 'string', format: 'uri' },
                          },
                          required: ['field', 'fileName', 'publicPath', 'url'],
                          additionalProperties: false,
                        },
                      },
                    },
                    required: ['questionId', 'questionNumber', 'images'],
                    additionalProperties: false,
                  },
                },
              },
            },
            400: {
              description: 'Invalid request parameters.',
            },
            404: {
              description: 'Question not found.',
            },
          },
          deprecated: false,
        },
      },
    },
    components: {
      schemas: {},
    },
  };
}

function serializeQuestionImageForGpt(request: Request, questionId: number, image: QuestionImage) {
  const publicPathMatch = QUESTION_IMAGE_PUBLIC_PATH_PATTERN.exec(image.publicPath);
  const fileName = publicPathMatch?.groups?.fileName;
  if (!fileName) {
    logger.warn({ questionId, publicPath: image.publicPath }, 'skip question image with invalid public path');
    return null;
  }

  return {
    field: image.field,
    fileName,
    publicPath: image.publicPath,
    url: createAbsolutePublicUrl(request, image.publicPath),
  };
}

function createAbsolutePublicUrl(request: Request, publicPath: string): string {
  return new URL(publicPath, createRequestOrigin(request)).toString();
}

function createRequestOrigin(request: Request): string {
  const requestHost = request.get('host');
  if (!requestHost) {
    throw new BadRequestError('缺少 Host 请求头');
  }

  return `${request.protocol}://${requestHost}`;
}

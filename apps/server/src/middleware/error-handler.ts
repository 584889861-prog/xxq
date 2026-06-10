import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError, ConflictError } from '../core/errors.js';
import { logger } from '../infra/logger.js';

const INTERNAL_ERROR_MESSAGE = '服务器内部错误';

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Express error handler signature requires 4 parameters
export function handleError(error: unknown, request: Request, response: Response, _next: NextFunction): void {
  if (error instanceof z.ZodError) {
    response.status(400).json({ message: '请求参数不合法', issues: error.issues });
    return;
  }

  if (error instanceof AppError) {
    response.status(error.statusCode).json({
      ...(error.code ? { code: error.code } : {}),
      message: error.expose ? error.message : INTERNAL_ERROR_MESSAGE,
    });
    return;
  }

  if (error instanceof Error && error.name === ConflictError.name) {
    response.status(409).json({ message: error.message });
    return;
  }

  logger.error({
    error,
    method: request.method,
    url: request.originalUrl,
  }, 'unhandled request error');

  response.status(500).json({ message: INTERNAL_ERROR_MESSAGE });
}

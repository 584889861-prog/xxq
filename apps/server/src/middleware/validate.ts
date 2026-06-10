import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny, z } from 'zod';

export function validateBody<TSchema extends ZodTypeAny>(schema: TSchema) {
  return (request: Request, response: Response, next: NextFunction) => {
    const parsedBody = schema.parse(request.body) as z.infer<TSchema>;
    request.body = parsedBody;
    response.locals.body = parsedBody;
    next();
  };
}

export function validateQuery<TSchema extends ZodTypeAny>(schema: TSchema) {
  return (request: Request, response: Response, next: NextFunction) => {
    response.locals.query = schema.parse(request.query) as z.infer<TSchema>;
    next();
  };
}

export function validateParams<TSchema extends ZodTypeAny>(schema: TSchema) {
  return (request: Request, response: Response, next: NextFunction) => {
    response.locals.params = schema.parse(request.params) as z.infer<TSchema>;
    next();
  };
}

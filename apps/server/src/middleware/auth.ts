import type { NextFunction, Request, Response } from 'express';
import type { AppUser, StudyRepository } from '../db/repository.js';
import { AuthError } from '../core/errors.js';

export const SESSION_COOKIE_NAME = 'xqq.sid';
export const SESSION_COOKIE_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 30;

declare module 'express-serve-static-core' {
  interface Request {
    user: AppUser;
  }
}

export function requireAuth(repository: StudyRepository) {
  return async (request: Request, _response: Response, next: NextFunction) => {
    try {
      const userId = request.session.userId;
      if (!userId) {
        throw new AuthError();
      }

      const user = await repository.getUserById(userId);
      if (!user) {
        throw new AuthError();
      }

      request.user = user;
      next();
    } catch (error) {
      next(error);
    }
  };
}

import { Router } from 'express';
import { loginRateLimiter } from '../middleware/rate-limiters.js';
import { requireAuth, SESSION_COOKIE_NAME } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { LOGIN_SCHEMA } from '../schemas/auth.schema.js';
import type { RouteDependencies } from './types.js';

export function createAuthRouter(input: RouteDependencies) {
  const router = Router();

  router.post('/login', loginRateLimiter, validateBody(LOGIN_SCHEMA), async (request, response) => {
    const user = await input.repository.verifyLogin(request.body.username, request.body.password);
    if (!user) {
      response.status(401).json({ message: '用户名或密码错误' });
      return;
    }

    request.session.userId = user.id;
    response.json({ user });
  });

  router.post('/logout', requireAuth(input.repository), (request, response, next) => {
    request.session.destroy((error) => {
      if (error) {
        next(error);
        return;
      }

      response.clearCookie(SESSION_COOKIE_NAME);
      response.json({ ok: true });
    });
  });

  router.get('/me', async (request, response) => {
    const userId = request.session.userId;
    if (!userId) {
      response.json({ user: null });
      return;
    }

    const user = await input.repository.getUserById(userId);
    if (!user) {
      response.clearCookie(SESSION_COOKIE_NAME);
      response.json({ user: null });
      return;
    }

    response.json({ user });
  });

  return router;
}

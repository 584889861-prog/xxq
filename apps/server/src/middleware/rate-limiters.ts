import { rateLimit } from 'express-rate-limit';

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const GLOBAL_MAX_REQUESTS = 600;
const LOGIN_MAX_REQUESTS = 8;
const AI_MAX_REQUESTS = 60;
const GLOBAL_RATE_LIMIT_EXEMPT_PATHS = new Set(['/api/auth/me', '/api/config']);

export const globalRateLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  limit: GLOBAL_MAX_REQUESTS,
  skip: (request) => GLOBAL_RATE_LIMIT_EXEMPT_PATHS.has(request.originalUrl.split('?')[0] ?? ''),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: '请求过于频繁，请稍后再试' },
});

export const loginRateLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  limit: LOGIN_MAX_REQUESTS,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { message: '登录尝试过于频繁，请稍后再试' },
});

export const aiRateLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  limit: AI_MAX_REQUESTS,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'AI 调用过于频繁，请稍后再试' },
});

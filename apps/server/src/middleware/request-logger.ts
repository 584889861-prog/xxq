import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { pinoHttp } from 'pino-http';
import { logger } from '../infra/logger.js';

const REQUEST_ID_HEADER = 'x-request-id';
const HEALTH_CHECK_PATH_PREFIX = '/health';

export const requestLogger = pinoHttp({
  logger,
  genReqId(request, response) {
    const incomingRequestId = request.headers[REQUEST_ID_HEADER];
    const requestId = Array.isArray(incomingRequestId)
      ? incomingRequestId[0]
      : incomingRequestId;
    const resolvedRequestId = requestId?.trim() || randomUUID();
    response.setHeader('X-Request-Id', resolvedRequestId);
    return resolvedRequestId;
  },
  autoLogging: {
    ignore(request) {
      return request.url?.startsWith(HEALTH_CHECK_PATH_PREFIX) ?? false;
    },
  },
  customProps(request) {
    const expressRequest = request as Partial<Request>;
    return {
      userId: expressRequest.user?.id ?? expressRequest.session?.userId,
    };
  },
  customSuccessMessage(_request, response) {
    return `request completed with ${response.statusCode}`;
  },
  customErrorMessage(_request, response) {
    return `request failed with ${response.statusCode}`;
  },
});

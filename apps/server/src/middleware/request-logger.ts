import { pinoHttp } from 'pino-http';
import { logger } from '../infra/logger.js';

export const requestLogger = pinoHttp({
  logger,
  customSuccessMessage(_request, response) {
    return `request completed with ${response.statusCode}`;
  },
  customErrorMessage(_request, response) {
    return `request failed with ${response.statusCode}`;
  },
});

import { Router, type NextFunction, type Request, type Response } from 'express';
import swaggerUi, { type SwaggerUiOptions } from 'swagger-ui-express';
import { createOpenApiDocument } from '../docs/openapi.js';

const OPENAPI_JSON_PATH = '/api-docs/openapi.json';
const SWAGGER_UI_PATH = '/api-docs';
const SWAGGER_UI_TITLE = '小七巧刷题 API 文档';
const SWAGGER_UI_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "img-src 'self' data: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
].join('; ');

const SWAGGER_UI_OPTIONS: SwaggerUiOptions = {
  customSiteTitle: SWAGGER_UI_TITLE,
  swaggerOptions: {
    url: OPENAPI_JSON_PATH,
    displayRequestDuration: true,
    persistAuthorization: true,
  },
};

export function createDocsRouter() {
  const router = Router();
  const openApiDocument = createOpenApiDocument();
  const swaggerUiHandler = swaggerUi.setup(undefined, SWAGGER_UI_OPTIONS);

  router.get(OPENAPI_JSON_PATH, (_request, response) => {
    response.json(openApiDocument);
  });
  router.get(SWAGGER_UI_PATH, applySwaggerUiContentSecurityPolicy, swaggerUiHandler);
  router.get(`${SWAGGER_UI_PATH}/`, applySwaggerUiContentSecurityPolicy, swaggerUiHandler);
  router.use(
    SWAGGER_UI_PATH,
    applySwaggerUiContentSecurityPolicy,
    ...swaggerUi.serveFiles(undefined, SWAGGER_UI_OPTIONS)
  );

  return router;
}

function applySwaggerUiContentSecurityPolicy(_request: Request, response: Response, next: NextFunction): void {
  response.setHeader('Content-Security-Policy', SWAGGER_UI_CONTENT_SECURITY_POLICY);
  next();
}

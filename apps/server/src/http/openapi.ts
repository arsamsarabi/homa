// Shared OpenAPI setup: the document info and the Hono factory every route module uses, so
// request validation failures all answer 400 with the same error shape.
import { OpenAPIHono, z } from '@hono/zod-openapi';
import type { Context, Env } from 'hono';

export const version: string = process.env.HOMA_VERSION ?? '0.0.0';

export const openApiConfig: {
  openapi: '3.1.0';
  info: { title: string; version: string; description: string };
  servers: { url: string }[];
  security: Record<string, string[]>[];
} = {
  openapi: '3.1.0',
  info: {
    title: 'Homa API',
    version,
    description:
      'Send an API key from Settings → Developer as `Authorization: Bearer <key>`. A `read` key may GET; ' +
      'a `write` key may also change your data. No key reaches sign-in, account, admin or key routes.',
  },
  servers: [{ url: '/api' }],
  security: [{ bearerAuth: [] }],
};

/** Registers the Bearer API key scheme that `openApiConfig.security` names. */
export function addSecuritySchemes(api: OpenAPIHono): void {
  api.openAPIRegistry.registerComponent('securitySchemes', 'bearerAuth', {
    type: 'http',
    scheme: 'bearer',
    description: 'An API key (homa_…). The web app signs in with a session cookie instead.',
  });
}

/** The error body every failed request gets. */
export const ApiError = z.object({ error: z.string() }).openapi('Error');

export const jsonContent = <T extends z.ZodType>(
  schema: T,
  description: string,
): { description: string; content: { 'application/json': { schema: T } } } => ({
  description,
  content: { 'application/json': { schema } },
});

/** What a request refused for the caller's plan gets. */
export const PlanError = ApiError.extend({ code: z.literal('plan_required'), feature: z.string() }).openapi(
  'PlanError',
);

export const jsonBody = <T extends z.ZodType>(
  schema: T,
): { body: { required: true; content: { 'application/json': { schema: T } } } } => ({
  body: { required: true, content: { 'application/json': { schema } } },
});

export const errorResponses = {
  400: jsonContent(ApiError, 'Invalid request'),
  401: jsonContent(ApiError, 'Not signed in'),
  402: jsonContent(PlanError, 'Needs a paid plan'),
  403: jsonContent(ApiError, 'Not allowed (or a read-only calendar)'),
  404: jsonContent(ApiError, 'Not found'),
  409: jsonContent(ApiError, 'Clashes with the current state (taken)'),
  429: jsonContent(ApiError, 'Too many requests'),
  503: jsonContent(ApiError, 'Temporarily unavailable'),
};

function validationHook(
  result: { success: true } | { success: false; error: z.ZodError },
  c: Context,
): Response | undefined {
  if (result.success) return undefined;
  return c.json({ error: result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') }, 400);
}

/** A route module. Invalid params, queries and bodies answer 400 listing each problem. */
export function newApi<E extends Env = Env>(): OpenAPIHono<E> {
  return new OpenAPIHono<E>({
    defaultHook: validationHook,
  });
}

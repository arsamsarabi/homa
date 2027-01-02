// The typed client for the Homa REST API. Only hooks call it.
import { type components, createHomaClient, type HomaClient } from '@homa/api-client';

export type EventInput = components['schemas']['EventInput'];
export type EventPatch = components['schemas']['EventPatch'];
export type ChannelInput = components['schemas']['NotificationChannelInput'];
export type ChannelPatch = components['schemas']['NotificationChannelPatch'];
export type TaskInput = components['schemas']['TaskInput'];
export type TaskPatch = components['schemas']['TaskPatch'];
export type RoutineInput = components['schemas']['RoutineInput'];
export type RoutinePatch = components['schemas']['RoutinePatch'];
export type PlanPreviewInput = components['schemas']['PlanPreviewInput'];
export type PlanConfirmInput = components['schemas']['PlanConfirmInput'];

/** Calls fetch at request time (not at import), so tests can swap it out. */
export const homaClient: HomaClient = createHomaClient('/api', {
  fetch: (input: Request): Promise<Response> => globalThis.fetch(input),
});

/** An API failure: the server's error message, the HTTP status and, for a plan refusal, what it was for. */
export class ApiError extends Error {
  override name = 'ApiError';
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly feature?: string,
  ) {
    super(message);
  }
}

/** Unwraps an openapi-fetch result, throwing ApiError with the API's error message. */
export async function unwrap<T>(call: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const { data, error, response } = await call;
  if (error !== undefined || !response.ok) {
    const body = error as { error?: unknown; code?: string; feature?: string } | undefined;
    throw new ApiError(
      typeof body?.error === 'string' ? body.error : response.statusText,
      response.status,
      body?.code,
      body?.feature,
    );
  }
  return data as T;
}

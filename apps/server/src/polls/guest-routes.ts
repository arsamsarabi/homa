// Public routes for poll guests: no session, the signed link in the path is the credential. A bad
// or expired link is a 404. Rate-limited per IP (and joins per IP and poll).
import { TooManyRequestsError } from '@homa/core';
import type { Db } from '@homa/db';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { Context } from 'hono';
import { emailLanguage } from '@/auth/emails';
import { clientIp } from '@/http/client-ip';
import { errorResponses as errors, jsonBody, jsonContent, newApi } from '@/http/openapi';
import { getInstanceSettings } from '@/instance/instance-service';
import type { NotifySettings } from '@/reminders';
import { type GuestLinks, guestLinks } from './guest-links';
import * as guests from './guests-service';
import type { PollMail } from './polls-service';
import { fixedWindow } from './rate-limit';
import { guestPollOut } from './responses';
import {
  GuestAnswerInput,
  GuestNameInput,
  GuestPoll,
  GuestToken,
  JoinInfo,
  JoinInput,
  JoinResult,
  MarksInput,
} from './schemas';

const tags = ['Poll guests'];
const HOUR_MS = 3_600_000;
const one: Record<200 | 400 | 404 | 429, ReturnType<typeof jsonContent>> = {
  200: jsonContent(GuestPoll, 'The poll as this guest sees it'),
  400: errors[400],
  404: errors[404],
  429: errors[429],
};

const r = {
  get: createRoute({
    method: 'get',
    path: '/guest/polls/{token}',
    operationId: 'getGuestPoll',
    tags,
    summary: 'The poll as the guest of this personal link sees it',
    request: { params: GuestToken },
    responses: { 200: one[200], 404: errors[404], 429: errors[429] },
  }),
  name: createRoute({
    method: 'put',
    path: '/guest/polls/{token}/name',
    operationId: 'setGuestName',
    tags,
    summary: 'The guest’s name, as others see it',
    request: { params: GuestToken, ...jsonBody(GuestNameInput) },
    responses: one,
  }),
  answer: createRoute({
    method: 'put',
    path: '/guest/polls/{token}/answers',
    operationId: 'answerGuestPoll',
    tags,
    summary: 'The guest’s answer, while the poll is open',
    request: { params: GuestToken, ...jsonBody(GuestAnswerInput) },
    responses: one,
  }),
  marks: createRoute({
    method: 'put',
    path: '/guest/polls/{token}/marks',
    operationId: 'markAsGuest',
    tags,
    summary: 'The guest’s marks on a trip or window poll, while it is open',
    request: { params: GuestToken, ...jsonBody(MarksInput) },
    responses: one,
  }),
  ics: createRoute({
    method: 'get',
    path: '/guest/polls/{token}/event.ics',
    operationId: 'getGuestPollIcs',
    tags,
    summary: 'The chosen time as an .ics, once the poll is finalized',
    request: { params: GuestToken },
    responses: {
      200: { description: 'The event', content: { 'text/calendar': { schema: z.string() } } },
      404: errors[404],
      429: errors[429],
    },
  }),
  joinInfo: createRoute({
    method: 'get',
    path: '/guest/join/{token}',
    operationId: 'getPollJoin',
    tags,
    summary: 'What a share link joins: the poll’s title, organizer and state',
    request: { params: GuestToken },
    responses: { 200: jsonContent(JoinInfo, 'The poll'), 404: errors[404], 429: errors[429] },
  }),
  join: createRoute({
    method: 'post',
    path: '/guest/join/{token}',
    operationId: 'joinPoll',
    tags,
    summary: 'Join a poll from its share link as a new guest; returns the personal link token',
    request: { params: GuestToken, ...jsonBody(JoinInput) },
    responses: { 200: jsonContent(JoinResult, 'Joined'), 400: errors[400], 404: errors[404], 429: errors[429] },
  }),
};

/**
 * Guest routes. Without `deps` (the OpenAPI dump) they're described only. `secret` signs guest
 * links; `notify` gives the app's address and, with SMTP, the joined email.
 */
export function guestPollsApi(deps?: {
  db: Db;
  notify?: NotifySettings;
  secret?: string;
  trustedProxy?: boolean;
}): OpenAPIHono {
  const app = newApi();
  // Each app gets its own counters.
  const perIp = fixedWindow(120, 60_000);
  const ipOf = (c: Context): string => clientIp(c, deps?.trustedProxy);
  const joins = fixedWindow(20, HOUR_MS);
  app.use('/guest/*', async (c, next) => {
    if (!perIp(ipOf(c))) throw new TooManyRequestsError();
    await next();
  });
  const db = (): Db => {
    if (!deps) throw new Error('guest routes ran without a database');
    return deps.db;
  };
  const links = (): GuestLinks => {
    if (!deps?.secret) throw new Error('guest routes ran without a secret');
    return guestLinks(deps.secret);
  };
  const mail = async (c: Context): Promise<PollMail | undefined> => {
    const send = deps?.notify?.sendMail;
    if (!send || !deps?.secret || !deps.notify) return undefined;
    return {
      links: links(),
      appUrl: deps.notify.appUrl,
      send,
      language: emailLanguage(c.req.raw, (await getInstanceSettings(db())).defaultLanguage),
    };
  };
  const token = (c: { req: { valid: (k: 'param') => { token: string } } }): string => c.req.valid('param').token;

  return app
    .openapi(r.get, async (c) => c.json(guestPollOut(await guests.guestPoll(db(), links(), token(c))), 200))
    .openapi(r.name, async (c) =>
      c.json(guestPollOut(await guests.setGuestName(db(), links(), token(c), c.req.valid('json').name)), 200),
    )
    .openapi(r.marks, async (c) =>
      c.json(guestPollOut(await guests.markAsGuest(db(), links(), token(c), c.req.valid('json').marks)), 200),
    )
    .openapi(r.answer, async (c) =>
      c.json(guestPollOut(await guests.answerAsGuest(db(), links(), token(c), c.req.valid('json'))), 200),
    )
    .openapi(r.ics, async (c) => {
      const ics = await guests.guestIcs(db(), links(), token(c));
      return c.body(ics, 200, {
        'content-type': 'text/calendar; charset=utf-8',
        'content-disposition': 'attachment; filename="event.ics"',
      });
    })
    .openapi(r.join, async (c) => {
      const t = token(c);
      // Keyed by the poll the link names, so a forged link can't spend another poll's allowance.
      const pollId = links().read('join', t)?.id ?? 'unknown';
      if (!joins(`${ipOf(c)} ${pollId}`)) throw new TooManyRequestsError();
      return c.json(await guests.joinPoll(db(), links(), t, c.req.valid('json'), await mail(c)), 200);
    })
    .openapi(r.joinInfo, async (c) => c.json(await guests.joinInfo(db(), links(), token(c)), 200));
}

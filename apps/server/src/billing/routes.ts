// /api/billing: the caller's plan and web checkout (session only; API keys are refused), and the two
// providers' webhooks, which carry their own proof.
import { UnavailableError } from '@homa/core';
import type { Db } from '@homa/db';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import { type Auth, requireUser, type UserVars } from '@/auth';
import { emailLanguage } from '@/auth/emails';
import { errorResponses as errors, jsonBody, jsonContent, newApi } from '@/http/openapi';
import { getInstanceSettings } from '@/instance/instance-service';
import type { NotifySettings } from '@/reminders';
import * as family from './family';
import * as revenuecat from './revenuecat';
import * as service from './service';
import type { BillingSettings } from './settings';
import * as stripe from './stripe';

const tags = ['Billing'];
const Tier = z.enum(['free', 'pro', 'family']);
const Choice = z.object({ tier: z.enum(['pro', 'family']), interval: z.enum(['month', 'year']) });
const Link = z.object({ url: z.string() }).openapi('BillingLink');
const count = z.number().int().nullable().openapi({ description: 'null is unlimited' });

const Billing = z
  .object({
    enabled: z.boolean().openapi({ description: 'Whether this Homa has paid plans' }),
    tier: Tier,
    limits: z.object({
      connections: count,
      openPolls: count,
      bookingTypes: count,
      routines: count,
      planDays: count,
      pollModes: z.boolean(),
      pollAssist: z.boolean(),
      bookingApproval: z.boolean(),
      channels: z.boolean(),
      apiKeys: z.boolean(),
      mobileExtras: z.boolean(),
    }),
    subscription: z
      .object({
        provider: z.enum(['stripe', 'revenuecat', 'grant']),
        tier: z.enum(['pro', 'family']),
        periodEnd: z.iso.datetime().nullable(),
        cancelAtPeriodEnd: z.boolean(),
        pastDue: z.boolean(),
        trial: z.boolean(),
      })
      .nullable(),
    family: z.enum(['owner', 'member']).nullable(),
    trialEligible: z.boolean(),
    web: z.boolean().openapi({ description: 'Whether checkout on the web is set up' }),
  })
  .openapi('Billing');

const done = { description: 'Done' };
const Family = z
  .object({
    role: z.enum(['owner', 'member']).nullable(),
    owner: z.object({ name: z.string(), email: z.string() }).nullable().openapi({ description: 'For members' }),
    members: z.array(z.object({ id: z.string(), name: z.string(), email: z.string() })),
    invites: z.array(z.object({ id: z.uuid(), email: z.string(), expiresAt: z.iso.datetime() })),
    seats: z.number().int().openapi({ description: 'The owner included' }),
  })
  .openapi('Family');

const r = {
  get: createRoute({
    method: 'get',
    path: '/billing',
    operationId: 'getBilling',
    tags,
    summary: 'Your plan',
    responses: { 200: jsonContent(Billing, 'The plan'), 401: errors[401] },
  }),
  checkout: createRoute({
    method: 'post',
    path: '/billing/checkout',
    operationId: 'startCheckout',
    tags,
    summary: 'Open a checkout page for a new plan',
    request: jsonBody(Choice),
    responses: {
      200: jsonContent(Link, 'Send the person here'),
      409: errors[409],
      401: errors[401],
      404: errors[404],
      503: errors[503],
    },
  }),
  portal: createRoute({
    method: 'post',
    path: '/billing/portal',
    operationId: 'openBillingPortal',
    tags,
    summary: 'Open the page to change cards, see invoices or cancel',
    responses: { 200: jsonContent(Link, 'Send the person here'), 401: errors[401], 404: errors[404], 503: errors[503] },
  }),
  change: createRoute({
    method: 'post',
    path: '/billing/change',
    operationId: 'changePlan',
    tags,
    summary: 'Move to another plan or billing period',
    request: jsonBody(Choice),
    responses: { 204: done, 409: errors[409], 401: errors[401], 404: errors[404], 503: errors[503] },
  }),
  family: createRoute({
    method: 'get',
    path: '/billing/family',
    operationId: 'getFamily',
    tags,
    summary: 'Your family plan’s seats',
    responses: { 200: jsonContent(Family, 'The family'), 401: errors[401] },
  }),
  invite: createRoute({
    method: 'post',
    path: '/billing/family/invites',
    operationId: 'inviteToFamily',
    tags,
    summary: 'Email someone an invite to a seat',
    request: jsonBody(z.object({ email: z.email() })),
    responses: { 204: done, 401: errors[401], 402: errors[402], 409: errors[409], 503: errors[503] },
  }),
  revoke: createRoute({
    method: 'delete',
    path: '/billing/family/invites/{id}',
    operationId: 'revokeFamilyInvite',
    tags,
    summary: 'Withdraw an invite',
    request: { params: z.object({ id: z.uuid() }) },
    responses: { 204: done, 401: errors[401], 404: errors[404] },
  }),
  join: createRoute({
    method: 'post',
    path: '/billing/family/join',
    operationId: 'joinFamily',
    tags,
    summary: 'Take the seat you were invited to',
    request: jsonBody(z.object({ token: z.string().min(1).max(100) })),
    responses: { 204: done, 401: errors[401], 404: errors[404], 409: errors[409] },
  }),
  remove: createRoute({
    method: 'delete',
    path: '/billing/family/members/{id}',
    operationId: 'removeFamilyMember',
    tags,
    summary: 'Remove a member, or leave',
    request: { params: z.object({ id: z.string() }) },
    responses: { 204: done, 401: errors[401], 404: errors[404] },
  }),
  refresh: createRoute({
    method: 'post',
    path: '/billing/refresh',
    operationId: 'refreshBilling',
    tags,
    summary: 'Read your app store purchases again',
    responses: { 204: done, 401: errors[401], 503: errors[503] },
  }),
};

export function billingApi(deps?: {
  db: Db;
  auth: Auth;
  billing?: BillingSettings;
  notify?: NotifySettings;
}): OpenAPIHono<UserVars> {
  const app = newApi<UserVars>();
  for (const path of ['/billing', '/billing/checkout', '/billing/portal', '/billing/change', '/billing/refresh'])
    app.use(path, requireUser(deps?.auth));
  app.use('/billing/family', requireUser(deps?.auth));
  app.use('/billing/family/*', requireUser(deps?.auth));
  const db = (): Db => {
    if (!deps) throw new Error('billing routes ran without a database');
    return deps.db;
  };
  const billing = (): BillingSettings | undefined => deps?.billing;

  app.post('/billing/webhooks/stripe', async (c) => {
    const s = billing()?.stripe;
    const body = await c.req.text();
    if (!s || !stripe.validSignature(c.req.header('stripe-signature') ?? '', body, s.webhookSecret))
      return c.json({ error: 'Bad signature' }, 401);
    await stripe.handleEvent(db(), s, body);
    return c.body(null, 204);
  });
  app.post('/billing/webhooks/revenuecat', async (c) => {
    const s = billing()?.revenuecat;
    if (!s || !revenuecat.validAuth(c.req.header('authorization') ?? '', s.webhookAuth))
      return c.json({ error: 'Bad authorization' }, 401);
    await revenuecat.handleEvent(db(), s, await c.req.text());
    return c.body(null, 204);
  });

  return app
    .openapi(r.get, async (c) => c.json(await service.overview(db(), billing(), c.var.userId), 200))
    .openapi(r.checkout, async (c) => {
      const { tier, interval } = c.req.valid('json');
      return c.json(await service.startCheckout(db(), billing(), c.var.userId, tier, interval), 200);
    })
    .openapi(r.portal, async (c) => c.json(await service.openPortal(db(), billing(), c.var.userId), 200))
    .openapi(r.change, async (c) => {
      const { tier, interval } = c.req.valid('json');
      await service.changePlan(db(), billing(), c.var.userId, tier, interval);
      return c.body(null, 204);
    })
    .openapi(r.family, async (c) => c.json(await family.getFamily(db(), c.var.userId), 200))
    .openapi(r.invite, async (c) => {
      const send = deps?.notify?.sendMail;
      const mail = send && {
        send,
        appUrl: deps?.notify?.appUrl ?? '',
        language: emailLanguage(c.req.raw, (await getInstanceSettings(db())).defaultLanguage),
      };
      await family.invite(db(), c.var.userId, c.req.valid('json').email, mail);
      return c.body(null, 204);
    })
    .openapi(r.revoke, async (c) => {
      await family.revoke(db(), c.var.userId, c.req.valid('param').id);
      return c.body(null, 204);
    })
    .openapi(r.join, async (c) => {
      await family.join(db(), c.var.userId, c.req.valid('json').token);
      return c.body(null, 204);
    })
    .openapi(r.remove, async (c) => {
      await family.remove(db(), c.var.userId, c.req.valid('param').id);
      return c.body(null, 204);
    })
    .openapi(r.refresh, async (c) => {
      const s = billing()?.revenuecat;
      if (!s) throw new UnavailableError('This Homa has no app store purchases');
      await revenuecat.pull(db(), s, c.var.userId);
      return c.body(null, 204);
    });
}

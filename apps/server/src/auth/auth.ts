// Better Auth: email and password accounts, sessions in Postgres. The first account on an
// instance becomes its admin, every account starts with a "Personal" calendar and the instance's
// default settings, and closed sign-ups turn new people away.
//
// With email set up, Better Auth sends password reset links, and (when required) new accounts
// confirm their address before they can sign in. The admin's account is marked confirmed when it's
// made: the setup code already proves they run the server, and a mail server that isn't working
// yet mustn't lock them out of their own instance.
//
// Optional OIDC (one provider from the environment) and passkeys (always available) use Better
// Auth's genericOAuth and @better-auth/passkey plugins. See docs/design/phase-6-sharing.md §6d.
//
// API keys (9b) use @better-auth/api-key for storage, hashing, expiry and the per-key rate limit.
// Its own HTTP endpoints are switched off: keys are made, listed and revoked only through
// /api/api-keys (session only), and checked by the Bearer middleware in src/api-keys/.

import { apiKey } from '@better-auth/api-key';
import { expo } from '@better-auth/expo';
import { passkey } from '@better-auth/passkey';
import { type Db, repo, schema } from '@homa/db';
import { type BetterAuthOptions, betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware, getSessionFromCtx } from 'better-auth/api';
import { admin, bearer, genericOAuth } from 'better-auth/plugins';
import { cancelWebSubscriptions } from '@/billing/service';
import type { BillingSettings } from '@/billing/settings';
import type { BookingMail } from '@/booking/bookings-service';
import { assignUsername } from '@/booking/usernames';
import { createCalendar } from '@/calendar/calendars-service';
import type { OidcSettings, PasskeySettings } from '@/config';
import { admitNewUser, applyNewUserDefaults, getInstanceSettings } from '@/instance/instance-service';
import { SETUP_CODE_HEADER, type SetupGate } from '@/instance/setup-code';
import { errorFields, log } from '@/log';
import { claimInviteForSignUp, INVITE_HEADER, recordInviteUse } from '@/people/invites-service';
import { guestLinks } from '@/polls/guest-links';
import { claimGuestSignUp } from '@/polls/guests-service';
import type { Mail } from '@/reminders';
import { checkSelfDeletion, prepareAccountDeletion } from './account-deletion';
import { type AccountEmail, accountDeletedEmail, accountEmail, emailLanguage } from './emails';

export const SIGN_UPS_CLOSED = 'Sign-ups are closed on this Homa. Ask its admin for an account.';
export const WRONG_SETUP_CODE = "That setup code isn't right. Find the current one in the server log.";
export const SETUP_LOCKED = 'Too many wrong setup codes. Restart Homa, then use the new code from the server log.';

/** The header the HTTP app puts the resolved client address in before Better Auth sees a request. */
export const CLIENT_IP_HEADER = 'x-homa-client-ip';

/** Better Auth's provider id for the single OIDC client. */
export const OIDC_PROVIDER_ID = 'oidc';

/** Each key may make this many requests per minute; more answer 429. */
export const API_KEY_RATE_LIMIT = { timeWindow: 60_000, maxRequests: 300 };

type AuthOptions = {
  secret: string;
  baseURL: string;
  /** Guards the first sign-up (the admin) with the code from the server log. */
  setupGate: SetupGate;
  /** Better Auth's per-IP limits (on in production by default); false only for automated tests. */
  rateLimit?: boolean;
  /** Sends email (HOMA_SMTP_URL). Without it there are no password reset or confirmation emails. */
  sendMail?: (m: Mail) => Promise<void>;
  /** New accounts must confirm their address before signing in. Needs `sendMail`. */
  requireEmailVerification?: boolean;
  /** Passkeys: rpID from HOMA_URL's host, rpName the instance name, origin HOMA_URL. */
  passkey: PasskeySettings;
  /** One OIDC provider, or null/undefined when unset. */
  oidc?: OidcSettings | null;
  /** Booking emails, so deleting an account tells its upcoming guests. */
  bookingMail?: BookingMail;
  /** So deleting an account stops its web subscription first. */
  billing?: BillingSettings;
};

/** Where the links in account emails land in the web app. */
export const VERIFY_EMAIL_PATH = '/verify-email';
export const RESET_PASSWORD_PATH = '/reset-password';

type EmailData = { user: { id: string; email: string; name: string; emailVerified: boolean }; url: string };

/** Better Auth's send callback for one kind of account email. */
function emailSender(
  db: Db,
  sendMail: (m: Mail) => Promise<void>,
  kind: AccountEmail,
  appUrl: string,
): (data: EmailData, request?: Request) => Promise<void> {
  return async ({ user, url }: EmailData, request?: Request): Promise<void> => {
    // Better Auth asks on every sign-up; the admin is already confirmed and needs no link.
    if (kind === 'verify' && user.emailVerified) return;
    // The links land on the web app's pages whatever the client asked for.
    const link = new URL(url);
    link.searchParams.set('callbackURL', kind === 'verify' ? VERIFY_EMAIL_PATH : RESET_PASSWORD_PATH);
    const send = async (): Promise<void> => {
      const { defaultLanguage } = await getInstanceSettings(db);
      await sendMail(accountEmail(kind, emailLanguage(request, defaultLanguage), user, link.toString(), appUrl));
    };
    // Not awaited: the reply must not take longer, or fail, only because the address has an account.
    send().catch((err: unknown) =>
      log.warn('account email failed', {
        kind,
        userId: user.id,
        error: err instanceof Error ? err.message : 'unknown',
      }),
    );
  };
}

function discoveryUrl(issuer: string): string {
  return `${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`;
}

// biome-ignore lint/nursery/useExplicitType: the inferred options type carries the plugin types that Auth is built from.
function authConfig(db: Db, opts: AuthOptions) {
  // Always register genericOAuth (empty config when OIDC is off) so the plugin tuple keeps
  // admin()'s session fields (role) under TypeScript.
  const plugins = [
    admin(),
    // Native clients (homa-mobile): cookie jar + Origin via expo-origin, and Bearer for RN fetch.
    expo(),
    bearer(),
    passkey({
      rpID: opts.passkey.rpID,
      rpName: opts.passkey.rpName,
      origin: opts.passkey.origin,
    }),
    apiKey({
      defaultPrefix: 'homa_',
      startingCharactersConfig: { charactersLength: 10 },
      requireName: true,
      maximumNameLength: 64,
      keyExpiration: { minExpiresIn: 1, maxExpiresIn: 365 },
      rateLimit: { enabled: true, ...API_KEY_RATE_LIMIT },
    }),
    genericOAuth({
      config: opts.oidc
        ? [
            {
              providerId: OIDC_PROVIDER_ID,
              clientId: opts.oidc.clientId,
              clientSecret: opts.oidc.clientSecret,
              discoveryUrl: discoveryUrl(opts.oidc.issuer),
              scopes: ['openid', 'email', 'profile'],
              redirectURI: opts.oidc.redirectUri,
            },
          ]
        : [],
    }),
  ];

  // Poll guest links double as invites (signed with the same secret as the guest routes).
  const links = guestLinks(opts.secret);

  return {
    secret: opts.secret,
    baseURL: opts.baseURL,
    basePath: '/api/auth',
    // Deep-link schemes for the Expo client (see @better-auth/expo). Web stays on HOMA_URL.
    trustedOrigins: ['homa://', 'homa://*', 'exp+homa-mobile://', 'exp+homa-mobile://*'],
    // The api-key plugin's client endpoints would let a session skip Homa's scopes and limits.
    disabledPaths: ['/api-key/create', '/api-key/get', '/api-key/list', '/api-key/update', '/api-key/delete'],
    ...(opts.rateLimit === false && { rateLimit: { enabled: false } }),
    database: drizzleAdapter(db, { provider: 'pg', schema, usePlural: true }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: Boolean(opts.requireEmailVerification && opts.sendMail),
      ...(opts.sendMail && { sendResetPassword: emailSender(db, opts.sendMail, 'reset', opts.baseURL) }),
      resetPasswordTokenExpiresIn: 60 * 60,
      // A reset is often because someone else may know the old password: sign out everywhere.
      revokeSessionsOnPasswordReset: true,
    },
    ...(opts.sendMail && {
      emailVerification: {
        sendVerificationEmail: emailSender(db, opts.sendMail, 'verify', opts.baseURL),
        // Someone who lost the first email gets a new link when they try to sign in.
        sendOnSignIn: true,
        autoSignInAfterVerification: true,
        expiresIn: 60 * 60,
      },
    }),
    plugins,
    // Rate limits key on the address Homa resolved (clientIp, HOMA_TRUSTED_PROXY), set on this header
    // by the HTTP app, never on an X-Forwarded-For a client could send itself.
    advanced: { ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] } },
    // Self-service deletion (phase 10): POST /api/auth/delete-user, checked in hooks.before.
    user: {
      deleteUser: {
        enabled: true,
        // After the password is checked and before anything is removed.
        beforeDelete: async (user: { id: string }): Promise<void> => {
          await cancelWebSubscriptions(db, opts.billing, user.id);
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const removing = ctx.path === '/admin/remove-user';
        if (ctx.path !== '/delete-user' && !removing) return;
        const session = await getSessionFromCtx(ctx);
        if (!session) return; // Better Auth answers 401 itself.
        if (removing) {
          // Only for a real removal: the admin plugin refuses everyone else after this hook.
          const target = (ctx.body as { userId?: unknown } | undefined)?.userId;
          const admin = (session.user as { role?: string | null }).role === 'admin';
          if (admin && typeof target === 'string' && target !== session.user.id)
            await cancelWebSubscriptions(db, opts.billing, target);
          return;
        }
        const accounts = await ctx.context.internalAdapter.findAccounts(session.user.id);
        await checkSelfDeletion(db, session.user, session.session, {
          password: (ctx.body as { password?: unknown } | undefined)?.password,
          hasPassword: accounts.some((a) => a.providerId === 'credential' && Boolean(a.password)),
        });
      }),
    },
    databaseHooks: {
      user: {
        // Both self-deletion and an admin's remove-user end here.
        delete: {
          before: async (user: { id: string }): Promise<void> => {
            await prepareAccountDeletion(db, user.id, opts.bookingMail);
          },
          after: async (
            user: { id: string; email: string; name: string },
            ctx: { request?: Request } | null,
          ): Promise<void> => {
            log.info('account deleted', { userId: user.id });
            const send = opts.sendMail;
            if (!send) return;
            const { defaultLanguage } = await getInstanceSettings(db);
            await send(accountDeletedEmail(emailLanguage(ctx?.request, defaultLanguage), user, opts.baseURL)).catch(
              (err: unknown) => log.warn('account deleted email failed', { userId: user.id, ...errorFields(err) }),
            );
          },
        },
        create: {
          before: async <U extends object>(
            user: U,
            ctx: { path: string; headers?: Headers } | null,
          ): Promise<{ data: U & { role: string } }> => {
            // Closed sign-ups turn away people signing themselves up, not accounts an admin creates
            // or people with an invite. OIDC first sign-ins also hit this hook.
            const selfSignUp = ctx !== null && ctx.path !== '/admin/create-user';
            const inviteToken = selfSignUp ? ctx.headers?.get(INVITE_HEADER) : null;
            const email = 'email' in user && typeof user.email === 'string' ? user.email : '';
            // Not FORBIDDEN: with email confirmation on, Better Auth turns a 403 from here into its
            // "check your email" reply for an address that's taken, and the message would be lost.
            const useInvite = (token: string): Promise<{ emailProven: boolean }> =>
              claimInviteForSignUp(db, token, email, links).catch((err: unknown) => {
                throw new APIError('BAD_REQUEST', { message: err instanceof Error ? err.message : 'Invalid invite' });
              });
            // A poll guest's link is checked before closed sign-ups are bypassed for it. (Its row is
            // claimed after the account exists; a real invite is claimed below, so two sign-ups
            // can't share one link.)
            const guestCheck = inviteToken && links.looksLike(inviteToken) ? await useInvite(inviteToken) : null;
            const role = await admitNewUser(db, selfSignUp && !inviteToken);
            if (!role) throw new APIError('BAD_REQUEST', { message: SIGN_UPS_CLOSED });
            if (inviteToken && role === 'user') {
              const claim = guestCheck ?? (await useInvite(inviteToken));
              // An invite emailed to this address proves it, so there's nothing left to confirm.
              if (claim.emailProven) return { data: { ...user, role, emailVerified: true } };
            }
            if (role === 'admin') {
              if (!opts.setupGate.check(ctx?.headers?.get(SETUP_CODE_HEADER))) {
                const message = opts.setupGate.locked() ? SETUP_LOCKED : WRONG_SETUP_CODE;
                throw new APIError('BAD_REQUEST', { message });
              }
              return { data: { ...user, role, emailVerified: true } };
            }
            return { data: { ...user, role } };
          },
          after: async (
            user: { id: string; name?: string; email?: string },
            ctx: { path: string; headers?: Headers } | null,
          ): Promise<void> => {
            const selfSignUp = ctx !== null && ctx.path !== '/admin/create-user';
            const inviteToken = selfSignUp ? ctx.headers?.get(INVITE_HEADER) : null;
            const guestToken = inviteToken && links.looksLike(inviteToken) ? inviteToken : null;
            if (inviteToken && !guestToken) await recordInviteUse(db, inviteToken, user.id);
            // Two sign-ups racing on an empty instance can both pass admitNewUser; keep the first.
            if ((await repo.findUserRole(db, user.id)) === 'admin' && (await repo.demoteIfAdminTaken(db, user.id)))
              log.warn('a second first sign-up became a user', { userId: user.id });
            await applyNewUserDefaults(db, user.id);
            // The booking links' name (9c); without one, the person picks it in Settings.
            await assignUsername(db, user.id, user.name ?? '', user.email ?? '').catch((err: unknown) =>
              log.warn('assigning a username failed', { userId: user.id, ...errorFields(err) }),
            );
            // Before the guest claim: a finalized poll's event is copied into this calendar.
            await createCalendar(db, user.id, { name: 'Personal' });
            if (guestToken)
              // The account exists now; a failed claim is logged, never a failed sign-up.
              await claimGuestSignUp(db, links, guestToken, user.id).catch((err: unknown) =>
                log.warn('claiming poll guest places failed', {
                  userId: user.id,
                  error: err instanceof Error ? err.message : 'unknown',
                }),
              );
          },
        },
      },
    },
  } satisfies BetterAuthOptions;
}

export type Auth = ReturnType<typeof betterAuth<ReturnType<typeof authConfig>>>;

export const createAuth = (db: Db, opts: AuthOptions): Auth => betterAuth(authConfig(db, opts));

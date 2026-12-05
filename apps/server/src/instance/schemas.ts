// Request and response shapes for the instance's settings.
import { isTimeZone } from '@homa/core';
import { z } from '@hono/zod-openapi';
import { WHO_CAN_INVITE } from '@/people/schemas';
import { SECONDARY_CALENDARS } from '@/settings/schemas';

export const SIGN_UPS = ['open', 'closed'] as const;
export const LANGUAGES = ['en', 'fa'] as const;

const Name = z.string().trim().min(1).max(60).openapi({ example: 'Homa', description: "The instance's name" });
const Language = z.enum(LANGUAGES).openapi({ description: "The web app's language until someone picks one" });

/** What anyone can see, signed in or not. */
export const PublicInstance = z
  .object({
    name: Name,
    signUpsOpen: z.boolean().openapi({ description: 'Whether new accounts can sign up' }),
    needsSetup: z.boolean().openapi({ description: 'True until the first account (the admin) exists' }),
    defaultLanguage: Language,
    googleCalendar: z.boolean().openapi({ description: 'Whether Google Calendar accounts can be connected' }),
    microsoftCalendar: z
      .boolean()
      .openapi({ description: 'Whether Microsoft accounts (Outlook.com, Microsoft 365) can be connected' }),
    passwordReset: z
      .boolean()
      .openapi({ description: 'Whether this server can email password reset links (it has email set up)' }),
    anyoneCanInvite: z.boolean().openapi({ description: 'Whether everyone, not only admins, can create invite links' }),
    oidc: z
      .object({
        name: z.string().openapi({ description: 'The sign-in button label ("Sign in with …")' }),
        redirectUri: z.string().openapi({ description: 'The redirect URI to register with the identity provider' }),
      })
      .nullable()
      .openapi({ description: 'Single sign-on when OIDC is configured from the environment; null otherwise' }),
    demo: z
      .object({ email: z.string(), password: z.string() })
      .nullable()
      .openapi({ description: "A demo instance's shared sign-in; null on every other instance" }),
  })
  .openapi('PublicInstance');

export const InstanceSettings = z
  .object({
    name: Name,
    signUps: z
      .enum(SIGN_UPS)
      .openapi({ description: 'Closed: only existing accounts can sign in, and people with an invite can sign up' }),
    invites: z.enum(WHO_CAN_INVITE).openapi({ description: 'Who can create invite links' }),
    defaultLanguage: Language,
    defaultHomeTz: z
      .string()
      .refine(isTimeZone, 'an IANA time zone like Europe/London')
      .nullable()
      .openapi({ example: 'Asia/Tehran', description: "New accounts' home zone; null uses each browser's" }),
    defaultSecondaryCalendar: z
      .enum(SECONDARY_CALENDARS)
      .openapi({ description: 'The second calendar new accounts start with' }),
  })
  .openapi('InstanceSettings');

export const InstanceSettingsPatch = InstanceSettings.partial().openapi('InstanceSettingsPatch');

/** `GET /admin/update`: the running version, and a newer release when there is one. */
export const UpdateStatus = z
  .object({
    current: z.string().openapi({ example: '1.1.0', description: 'The version this server runs' }),
    update: z
      .object({
        latest: z.string().openapi({ example: '1.2.0' }),
        level: z.enum(['patch', 'minor', 'major', 'breaking']).openapi({
          description: 'How big the jump is; `breaking` when any release in between has a Breaking section',
        }),
        url: z.string().openapi({ description: "The newest release's notes" }),
      })
      .nullable()
      .openapi({ description: 'Null when up to date, when the check is off, or when GitHub could not be reached' }),
  })
  .openapi('UpdateStatus');

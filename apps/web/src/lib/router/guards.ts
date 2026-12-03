// Route guards: signed-out pages send signed-in people to the calendar, the app sends signed-out
// people to sign in, and a new instance sends everyone to set up its admin first.
import type { QueryClient } from '@tanstack/react-query';
import { redirect } from '@tanstack/react-router';
import { instanceQuery } from '@/hooks/instance';
import { sessionQuery } from '@/hooks/session';
import { applyDefaultLanguage } from '@/lib/i18n';

export type RouterContext = { queryClient: QueryClient };
type GuardArgs = { context: RouterContext };

/** Every page: switch to the instance's default language unless this browser chose one. */
export async function applyInstanceLanguage({
  context,
  location,
}: GuardArgs & { location: { pathname: string } }): Promise<void> {
  // A public booking page (9c) is for guests: it stays in their browser's language.
  if (location.pathname.startsWith('/b/')) return;
  try {
    applyDefaultLanguage((await context.queryClient.ensureQueryData(instanceQuery)).defaultLanguage);
  } catch (err: unknown) {
    // Not fatal: the page still works in the browser's language.
    console.error('could not load the instance', err);
  }
}

export async function requireSignedOut({ context }: GuardArgs): Promise<void> {
  if (await context.queryClient.ensureQueryData(sessionQuery)) throw redirect({ to: '/' });
  if ((await context.queryClient.ensureQueryData(instanceQuery)).needsSetup) throw redirect({ to: '/setup' });
}

/** The sign-up page, when the admin left sign-ups open or the link carries an invite. */
export async function requireSignUpsOpen(args: GuardArgs & { search?: { invite?: string } }): Promise<void> {
  await requireSignedOut(args);
  if (args.search?.invite) return; // the server checks the invite at sign-up
  if (!(await args.context.queryClient.ensureQueryData(instanceQuery)).signUpsOpen) throw redirect({ to: '/sign-in' });
}

export async function requireSignedIn({ context }: GuardArgs): Promise<void> {
  if (!(await context.queryClient.ensureQueryData(sessionQuery))) throw redirect({ to: '/sign-in' });
}

export async function requireAdmin({ context }: GuardArgs): Promise<void> {
  if ((await context.queryClient.ensureQueryData(sessionQuery))?.user.role !== 'admin') throw redirect({ to: '/' });
}

/** The setup journey: for a new instance, and for its admin while they finish the later steps. */
export async function requireSetup({ context }: GuardArgs): Promise<void> {
  if ((await context.queryClient.ensureQueryData(instanceQuery)).needsSetup) return;
  const session = await context.queryClient.ensureQueryData(sessionQuery);
  if (!session) throw redirect({ to: '/sign-in' });
  if (session.user.role !== 'admin') throw redirect({ to: '/' });
}

/** Pages that read the session either way (signed in or not) before they render. */
export async function loadSession({ context }: GuardArgs): Promise<void> {
  await context.queryClient.ensureQueryData(sessionQuery);
}

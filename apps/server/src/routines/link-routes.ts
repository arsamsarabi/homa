// The one-tap links in a nudge, /r/{token}/done|skip (8a): no session, the signed token is the
// credential. Mounted outside /api, as /feeds is. GET answers with a small page that submits itself
// as a POST, and the POST marks the run: mail scanners that fetch links (GET only, mostly without
// scripts) can't tick a session, and a person still taps once. Invalid links are a 404 page,
// expired or already answered ones a 410 page, in the owner's language.
import type { Db } from '@homa/db';
import { Hono } from 'hono';
import { escapeHtml } from '@/email/layout';
import { answerFromLink, type LinkAnswer } from './nudges';

const ACTIONS = { done: 'done', skip: 'skipped' } as const;

const TEXT = {
  en: {
    confirm: { done: (t: string): string => `Mark ${t} done`, skip: (t: string): string => `Skip ${t}` },
    answered: { done: (t: string): string => `Marked ${t} done`, skip: (t: string): string => `Skipped ${t}` },
    used: 'You already answered for this session. You can change it in Homa.',
    expired: 'This link has expired. Open Homa to mark the session.',
    invalid: "This link doesn't work. Open Homa to mark the session.",
    open: 'Open Homa',
  },
  fa: {
    confirm: {
      done: (t: string): string => `${t} را انجام‌شده علامت بزنید`,
      skip: (t: string): string => `${t} را رد کنید`,
    },
    answered: {
      done: (t: string): string => `${t} انجام‌شده علامت خورد`,
      skip: (t: string): string => `${t} رد شد`,
    },
    used: 'قبلاً برای این جلسه پاسخ داده‌اید. می‌توانید آن را در هما تغییر دهید.',
    expired: 'این پیوند منقضی شده است. برای علامت زدن جلسه، هما را باز کنید.',
    invalid: 'این پیوند کار نمی‌کند. برای علامت زدن جلسه، هما را باز کنید.',
    open: 'باز کردن هما',
  },
} as const;

/** A small branded page for a one-tap link's answer (also used by 9c's booking links). */
export function linkPage(language: 'en' | 'fa', heading: string, body: string): string {
  const dir = language === 'fa' ? 'rtl' : 'ltr';
  return `<!doctype html>
<html lang="${language}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex">
<title>${escapeHtml(heading)}</title>
<style>
  body { margin: 0; padding: 32px 16px; font: 16px/1.6 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f9f5f2; color: #22223b; }
  main { max-width: 480px; margin: 0 auto; padding: 32px; background: #fefcfb; border: 1px solid #c9ada7; border-radius: 12px; }
  h1 { margin: 0 0 16px; font-size: 24px; }
  button, .button { display: inline-block; padding: 12px 20px; border: 0; border-radius: 12px; background: #4a4e69; color: #f2e9e4; font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; }
  @media (prefers-color-scheme: dark) {
    body { background: #16162a; color: #f2e9e4; }
    main { background: #22223b; }
    button, .button { background: #c9ada7; color: #22223b; }
  }
</style>
</head>
<body><main><h1>${escapeHtml(heading)}</h1>
${body}
</main></body>
</html>
`;
}

export function routineLinksApi(deps: { db: Db; secret: string }): Hono {
  const app = new Hono();
  const answer = async (token: string, action: string, apply: boolean, acceptLanguage = ''): Promise<Response> => {
    const status = ACTIONS[action as keyof typeof ACTIONS];
    const a: LinkAnswer = status
      ? await answerFromLink(deps.db, deps.secret, token, status, apply)
      : { result: 'invalid' };
    const language = (a.result === 'invalid' ? acceptLanguage : a.language).toLowerCase().startsWith('fa')
      ? 'fa'
      : 'en';
    const w = TEXT[language];
    const open = `<p><a class="button" href="/">${escapeHtml(w.open)}</a></p>`;
    const html = (code: 200 | 404 | 410, heading: string, body: string): Response =>
      new Response(linkPage(language, heading, body), {
        status: code,
        // The token is in the URL: never send it on, never keep the page.
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'referrer-policy': 'no-referrer',
        },
      });
    const act = action as 'done' | 'skip';
    switch (a.result) {
      case 'invalid':
        return html(404, w.invalid, open);
      case 'expired':
        return html(410, a.title, `<p>${escapeHtml(w.expired)}</p>${open}`);
      case 'used':
        return html(410, a.title, `<p>${escapeHtml(w.used)}</p>${open}`);
      case 'confirm':
        return html(
          200,
          a.title,
          `<form method="post"><button type="submit">${escapeHtml(w.confirm[act](a.title))}</button></form>
<script>document.forms[0].submit()</script>`,
        );
      case 'answered':
        return html(200, w.answered[act](a.title), open);
    }
  };
  app.get('/r/:token/:action', (c) =>
    answer(c.req.param('token'), c.req.param('action'), false, c.req.header('accept-language')),
  );
  app.post('/r/:token/:action', (c) =>
    answer(c.req.param('token'), c.req.param('action'), true, c.req.header('accept-language')),
  );
  return app;
}

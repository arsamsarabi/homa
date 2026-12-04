// The links in booking emails (9c), outside /api: no session, the token is the credential.
// - /b/cancel/{token}: the guest's cancel link. GET shows what it cancels with a button; POST cancels.
//   It never submits itself, since cancelling can't be undone.
// - /b/approve/{token} and /b/decline/{token}: the owner's answers. GET is a page and POST acts (mail
//   scanners fetch links). Approve's page submits itself, as for 8a nudges; Decline's waits for its
//   button, since a declined guest can't be un-declined. An approve whose time has filled meanwhile
//   is a 409 page and stays pending.
// Invalid links are a 404 page, used or expired ones a 410 page.
import type { Db } from '@homa/db';
import { Hono } from 'hono';
import { escapeHtml } from '@/email/layout';
import { linkPage } from '@/routines/link-routes';
import { answerFromLink, type BookingMail, cancelFromLink } from './bookings-service';

const TEXT = {
  en: {
    cancelHeading: (t: string): string => `Cancel ${t}?`,
    cancelBody: (w: string): string => `Your booking on ${w} will be cancelled, and both of you get an email.`,
    cancelButton: 'Cancel booking',
    cancelled: (t: string): string => `${t} is cancelled`,
    cancelUsed: 'This booking is already over: cancelled, declined or lapsed.',
    approve: (t: string, g: string): string => `Approve ${t} with ${g}`,
    decline: (t: string, g: string): string => `Decline ${t} with ${g}`,
    approved: (t: string, g: string): string => `Approved ${t} with ${g}`,
    declined: (t: string, g: string): string => `Declined ${t} with ${g}`,
    answerUsed: 'This booking was already answered or cancelled. See it in Homa.',
    clash: 'That time is no longer free, so the request is still waiting. Decline it, or free the time first.',
    expired: 'This request lapsed after 48 hours without an answer.',
    invalid: "This link doesn't work.",
    open: 'Open Homa',
  },
  fa: {
    cancelHeading: (t: string): string => `${t} لغو شود؟`,
    cancelBody: (w: string): string => `رزرو شما در ${w} لغو می‌شود و به هر دو نفر ایمیل می‌رسد.`,
    cancelButton: 'لغو رزرو',
    cancelled: (t: string): string => `${t} لغو شد`,
    cancelUsed: 'این رزرو دیگر فعال نیست: لغو یا رد شده یا از اعتبار افتاده است.',
    approve: (t: string, g: string): string => `تأیید ${t} با ${g}`,
    decline: (t: string, g: string): string => `رد ${t} با ${g}`,
    approved: (t: string, g: string): string => `${t} با ${g} تأیید شد`,
    declined: (t: string, g: string): string => `${t} با ${g} رد شد`,
    answerUsed: 'به این رزرو قبلاً پاسخ داده شده یا لغو شده است. آن را در هما ببینید.',
    clash: 'این زمان دیگر آزاد نیست، پس درخواست هنوز منتظر است. آن را رد کنید یا اول زمان را آزاد کنید.',
    expired: 'این درخواست پس از ۴۸ ساعت بی‌پاسخ ماندن از اعتبار افتاد.',
    invalid: 'این پیوند کار نمی‌کند.',
    open: 'باز کردن هما',
  },
} as const;

const html = (language: 'en' | 'fa', code: 200 | 404 | 409 | 410, heading: string, body: string): Response =>
  new Response(linkPage(language, heading, body), {
    status: code,
    // The token is in the URL: never send it on, never keep the page.
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
    },
  });

const fromHeader = (acceptLanguage = ''): 'en' | 'fa' => (acceptLanguage.toLowerCase().startsWith('fa') ? 'fa' : 'en');
const p = (s: string): string => `<p>${escapeHtml(s)}</p>`;

export function bookingLinksApi(deps: { db: Db; secret: string; mail?: () => BookingMail | undefined }): Hono {
  const app = new Hono();
  const cancel = async (token: string, apply: boolean, acceptLanguage?: string): Promise<Response> => {
    const a = await cancelFromLink(deps.db, token, apply, deps.mail?.());
    if (a.result === 'invalid') {
      const language = fromHeader(acceptLanguage);
      return html(language, 404, TEXT[language].invalid, '');
    }
    const w = TEXT[a.language];
    switch (a.result) {
      case 'used':
        return html(a.language, 410, a.title, p(w.cancelUsed));
      case 'confirm':
        return html(
          a.language,
          200,
          w.cancelHeading(a.title),
          `${p(w.cancelBody(a.when))}<form method="post"><button type="submit">${escapeHtml(w.cancelButton)}</button></form>`,
        );
      case 'cancelled':
        return html(a.language, 200, w.cancelled(a.title), p(a.when));
    }
  };
  const answer = async (
    token: string,
    action: 'approve' | 'decline',
    apply: boolean,
    acceptLanguage?: string,
  ): Promise<Response> => {
    const a = await answerFromLink(deps.db, deps.secret, token, action, apply, deps.mail?.());
    if (a.result === 'invalid') {
      const language = fromHeader(acceptLanguage);
      return html(language, 404, TEXT[language].invalid, '');
    }
    const w = TEXT[a.language];
    const open = `<p><a class="button" href="/booking">${escapeHtml(w.open)}</a></p>`;
    switch (a.result) {
      case 'expired':
        return html(a.language, 410, a.title, `${p(w.expired)}${open}`);
      case 'used':
        return html(a.language, 410, a.title, `${p(w.answerUsed)}${open}`);
      case 'clash':
        return html(a.language, 409, a.title, `${p(w.clash)}${open}`);
      case 'confirm':
        return html(
          a.language,
          200,
          a.title,
          `${p(a.when)}<form method="post"><button type="submit">${escapeHtml(w[action](a.title, a.guest))}</button></form>${
            action === 'approve' ? '\n<script>document.forms[0].submit()</script>' : ''
          }`,
        );
      case 'answered':
        return html(
          a.language,
          200,
          action === 'approve' ? w.approved(a.title, a.guest) : w.declined(a.title, a.guest),
          `${p(a.when)}${open}`,
        );
    }
  };
  app.get('/b/cancel/:token', (c) => cancel(c.req.param('token'), false, c.req.header('accept-language')));
  app.post('/b/cancel/:token', (c) => cancel(c.req.param('token'), true, c.req.header('accept-language')));
  for (const action of ['approve', 'decline'] as const) {
    app.get(`/b/${action}/:token`, (c) => answer(c.req.param('token'), action, false, c.req.header('accept-language')));
    app.post(`/b/${action}/:token`, (c) => answer(c.req.param('token'), action, true, c.req.header('accept-language')));
  }
  return app;
}

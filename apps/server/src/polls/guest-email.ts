// The emails a poll guest gets (invited, their link after joining, the time set, cancelled), in
// English or Farsi, in the shared email layout.
import { type EmailLanguage, emailHtml } from '@/email/layout';
import type { Mail } from '@/reminders';

export type GuestMailKind = 'invite' | 'joined' | 'finalized' | 'cancelled';

type Vars = { organizer: string; title: string; when?: string; url: string; ics?: string };
type Words = { subject: (v: Vars) => string; body: (v: Vars) => string; button: string; personal: boolean };

const TEXT: Record<EmailLanguage, Record<GuestMailKind, Words> & { orLink: string; note: string }> = {
  en: {
    invite: {
      subject: (v: Vars): string => `${v.organizer} asks: when can you do ${v.title}?`,
      body: (v: Vars): string =>
        `${v.organizer} uses Homa to find a time for ${v.title}. You don't need an account to answer.`,
      button: 'Answer',
      personal: true,
    },
    joined: {
      subject: (v: Vars): string => `Your link for ${v.title}`,
      body: (v: Vars): string =>
        `You joined ${v.organizer}'s poll for ${v.title} on Homa. Keep this email: the link brings you back to your answer.`,
      button: 'Answer',
      personal: true,
    },
    finalized: {
      subject: (v: Vars): string => `${v.title} is set: ${v.when ?? ''}`,
      body: (v: Vars): string =>
        `${v.organizer} picked a time for ${v.title}, which you were asked about on Homa: ${v.when ?? ''}.`,
      button: 'Open the poll',
      personal: false,
    },
    cancelled: {
      subject: (v: Vars): string => `${v.title} was cancelled`,
      body: (v: Vars): string => `${v.organizer} cancelled ${v.title}, which you were asked about on Homa.`,
      button: 'Open the poll',
      personal: false,
    },
    orLink: "If the button doesn't work, open this link:",
    note: 'This link is just for you. Anyone who has it can answer as you.',
  },
  fa: {
    invite: {
      subject: (v: Vars): string => `${v.organizer} می‌پرسد: کی برای ${v.title} وقت دارید؟`,
      body: (v: Vars): string =>
        `${v.organizer} با هما دنبال زمانی برای ${v.title} است. برای پاسخ دادن به حساب نیازی ندارید.`,
      button: 'پاسخ دادن',
      personal: true,
    },
    joined: {
      subject: (v: Vars): string => `پیوند شما برای ${v.title}`,
      body: (v: Vars): string =>
        `به نظرسنجی ${v.organizer} برای ${v.title} در هما پیوستید. این ایمیل را نگه دارید؛ این پیوند شما را به پاسختان برمی‌گرداند.`,
      button: 'پاسخ دادن',
      personal: true,
    },
    finalized: {
      subject: (v: Vars): string => `${v.title} قطعی شد: ${v.when ?? ''}`,
      body: (v: Vars): string =>
        `${v.organizer} برای ${v.title}، که در هما درباره‌اش از شما پرسیده بود، زمانی را انتخاب کرد: ${v.when ?? ''}.`,
      button: 'باز کردن نظرسنجی',
      personal: false,
    },
    cancelled: {
      subject: (v: Vars): string => `${v.title} لغو شد`,
      body: (v: Vars): string => `${v.organizer} ${v.title} را، که در هما درباره‌اش از شما پرسیده بود، لغو کرد.`,
      button: 'باز کردن نظرسنجی',
      personal: false,
    },
    orLink: 'اگر دکمه کار نکرد، این پیوند را باز کنید:',
    note: 'این پیوند فقط برای شماست. هر کسی که آن را داشته باشد می‌تواند به جای شما پاسخ دهد.',
  },
};

export function guestEmail(language: EmailLanguage, kind: GuestMailKind, to: string, v: Vars, appUrl: string): Mail {
  const t = TEXT[language];
  const w = t[kind];
  const subject = w.subject(v);
  const body = w.body(v);
  const note = w.personal ? t.note : undefined;
  const text = `${body}\n\n${w.button}: ${v.url}\n${note ? `\n${note}\n` : ''}`;
  const html = emailHtml({
    language,
    appUrl,
    title: subject,
    heading: subject,
    paragraphs: [body],
    button: { label: w.button, url: v.url, fallback: t.orLink },
    ...(note && { note }),
  });
  const attachments =
    kind === 'finalized' && v.ics
      ? [{ filename: 'invite.ics', content: v.ics, contentType: 'text/calendar; method=PUBLISH' }]
      : undefined;
  return { to, subject, text, html, ...(attachments && { attachments }) };
}

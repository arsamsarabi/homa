// The email a family invite is sent in, in English or Farsi, in the shared email layout.
import { type EmailLanguage, emailHtml } from '@/email/layout';
import type { Mail } from '@/reminders';

const TEXT = {
  en: {
    subject: (owner: string): string => `${owner} invited you to their Homa Family plan`,
    heading: 'Join a Homa Family plan',
    body: (owner: string): string =>
      `${owner} is giving you a seat on their Homa Family plan. It doesn’t share either of your calendars.`,
    button: 'Take the seat',
    orLink: "If the button doesn't work, open this link:",
    note: 'Sign in with this email address to use the link. It works once, for 7 days.',
  },
  fa: {
    subject: (owner: string): string => `${owner} شما را به طرح خانوادهٔ هما دعوت کرده است`,
    heading: 'به طرح خانوادهٔ هما بپیوندید',
    body: (owner: string): string =>
      `${owner} یک جا در طرح خانوادهٔ هما به شما می‌دهد. تقویم هیچ‌کدام از شما هم‌رسانی نمی‌شود.`,
    button: 'پذیرفتن جا',
    orLink: 'اگر دکمه کار نکرد، این پیوند را باز کنید:',
    note: 'برای استفاده از پیوند با همین نشانی ایمیل وارد شوید. فقط یک بار و تا ۷ روز کار می‌کند.',
  },
} as const;

export function familyEmail(language: EmailLanguage, to: string, owner: string, url: string, appUrl: string): Mail {
  const w = TEXT[language];
  const subject = w.subject(owner);
  const body = w.body(owner);
  const text = `${body}\n\n${w.button}: ${url}\n\n${w.note}\n`;
  const html = emailHtml({
    language,
    appUrl,
    title: subject,
    heading: w.heading,
    paragraphs: [body],
    button: { label: w.button, url, fallback: w.orLink },
    note: w.note,
  });
  return { to, subject, text, html };
}

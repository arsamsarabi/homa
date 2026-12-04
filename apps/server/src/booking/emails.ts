// The emails a booking sends (9c), in English or Farsi, in the shared email layout. Guests get theirs
// in the language their browser had when they booked, times in their zone; owners in the instance's
// language, times in their home zone.
import { type EmailLanguage, emailHtml } from '@/email/layout';
import type { Mail } from '@/reminders';

export type GuestMailKind = 'booked' | 'requested' | 'approved' | 'declined' | 'expired' | 'cancelled' | 'youCancelled';
export type OwnerMailKind = 'booked' | 'requested' | 'cancelled';

type Vars = { title: string; owner: string; guest: string; email: string; when: string; note: string | null };
type Words = { subject: (v: Vars) => string; body: (v: Vars) => string };

const GUEST: Record<EmailLanguage, Record<GuestMailKind, Words>> = {
  en: {
    booked: {
      subject: (v: Vars): string => `Booked: ${v.title} with ${v.owner}, ${v.when}`,
      body: (v: Vars): string => `Your ${v.title} with ${v.owner} is booked for ${v.when}. The invite is attached.`,
    },
    requested: {
      subject: (v: Vars): string => `Requested: ${v.title} with ${v.owner}, ${v.when}`,
      body: (v: Vars): string =>
        `You asked ${v.owner} for ${v.title} on ${v.when}. We'll email you when they approve or decline. If they don't answer within 48 hours, the request lapses.`,
    },
    approved: {
      subject: (v: Vars): string => `Confirmed: ${v.title} with ${v.owner}, ${v.when}`,
      body: (v: Vars): string => `${v.owner} approved your ${v.title} on ${v.when}. The invite is attached.`,
    },
    declined: {
      subject: (v: Vars): string => `Declined: ${v.title} with ${v.owner}`,
      body: (v: Vars): string => `${v.owner} declined your request for ${v.title} on ${v.when}.`,
    },
    expired: {
      subject: (v: Vars): string => `Your request for ${v.title} lapsed`,
      body: (v: Vars): string =>
        `${v.owner} didn't answer your request for ${v.title} on ${v.when} within 48 hours, so it lapsed. You can book another time.`,
    },
    cancelled: {
      subject: (v: Vars): string => `Cancelled: ${v.title} with ${v.owner}`,
      body: (v: Vars): string => `${v.owner} cancelled your ${v.title} on ${v.when}.`,
    },
    youCancelled: {
      subject: (v: Vars): string => `You cancelled ${v.title} with ${v.owner}`,
      body: (v: Vars): string => `Your ${v.title} with ${v.owner} on ${v.when} is cancelled.`,
    },
  },
  fa: {
    booked: {
      subject: (v: Vars): string => `رزرو شد: ${v.title} با ${v.owner}، ${v.when}`,
      body: (v: Vars): string => `${v.title} شما با ${v.owner} برای ${v.when} رزرو شد. دعوت‌نامه پیوست است.`,
    },
    requested: {
      subject: (v: Vars): string => `درخواست شد: ${v.title} با ${v.owner}، ${v.when}`,
      body: (v: Vars): string =>
        `از ${v.owner} برای ${v.title} در ${v.when} وقت خواستید. وقتی تأیید یا رد کند، به شما ایمیل می‌زنیم. اگر تا ۴۸ ساعت پاسخ ندهد، درخواست از اعتبار می‌افتد.`,
    },
    approved: {
      subject: (v: Vars): string => `تأیید شد: ${v.title} با ${v.owner}، ${v.when}`,
      body: (v: Vars): string => `${v.owner} ${v.title} شما را برای ${v.when} تأیید کرد. دعوت‌نامه پیوست است.`,
    },
    declined: {
      subject: (v: Vars): string => `رد شد: ${v.title} با ${v.owner}`,
      body: (v: Vars): string => `${v.owner} درخواست شما برای ${v.title} در ${v.when} را رد کرد.`,
    },
    expired: {
      subject: (v: Vars): string => `درخواست شما برای ${v.title} از اعتبار افتاد`,
      body: (v: Vars): string =>
        `${v.owner} تا ۴۸ ساعت به درخواست شما برای ${v.title} در ${v.when} پاسخ نداد، پس از اعتبار افتاد. می‌توانید زمان دیگری رزرو کنید.`,
    },
    cancelled: {
      subject: (v: Vars): string => `لغو شد: ${v.title} با ${v.owner}`,
      body: (v: Vars): string => `${v.owner} ${v.title} شما در ${v.when} را لغو کرد.`,
    },
    youCancelled: {
      subject: (v: Vars): string => `${v.title} با ${v.owner} را لغو کردید`,
      body: (v: Vars): string => `${v.title} شما با ${v.owner} در ${v.when} لغو شد.`,
    },
  },
};

const OWNER: Record<EmailLanguage, Record<OwnerMailKind, Words>> = {
  en: {
    booked: {
      subject: (v: Vars): string => `${v.guest} booked ${v.title}: ${v.when}`,
      body: (v: Vars): string => `${v.guest} (${v.email}) booked ${v.title} for ${v.when}. It's in your calendar.`,
    },
    requested: {
      subject: (v: Vars): string => `${v.guest} asks to book ${v.title}: ${v.when}`,
      body: (v: Vars): string =>
        `${v.guest} (${v.email}) asks to book ${v.title} for ${v.when}. The time is held for you until you answer, for up to 48 hours.`,
    },
    cancelled: {
      subject: (v: Vars): string => `${v.guest} cancelled ${v.title}: ${v.when}`,
      body: (v: Vars): string => `${v.guest} (${v.email}) cancelled ${v.title} on ${v.when}. The time is free again.`,
    },
  },
  fa: {
    booked: {
      subject: (v: Vars): string => `${v.guest} ${v.title} را رزرو کرد: ${v.when}`,
      body: (v: Vars): string => `${v.guest} (${v.email}) ${v.title} را برای ${v.when} رزرو کرد. در تقویم شماست.`,
    },
    requested: {
      subject: (v: Vars): string => `${v.guest} می‌خواهد ${v.title} را رزرو کند: ${v.when}`,
      body: (v: Vars): string =>
        `${v.guest} (${v.email}) می‌خواهد ${v.title} را برای ${v.when} رزرو کند. این زمان تا وقتی پاسخ دهید، حداکثر ۴۸ ساعت، برایتان نگه داشته می‌شود.`,
    },
    cancelled: {
      subject: (v: Vars): string => `${v.guest} ${v.title} را لغو کرد: ${v.when}`,
      body: (v: Vars): string =>
        `${v.guest} (${v.email}) ${v.title} در ${v.when} را لغو کرد. این زمان دوباره آزاد است.`,
    },
  },
};

const BUTTONS = {
  en: {
    cancel: 'Cancel booking',
    bookAgain: 'Book another time',
    open: 'Open bookings',
    approve: 'Approve',
    decline: 'Decline',
    orLink: "If the button doesn't work, open this link:",
    note: 'Note',
  },
  fa: {
    cancel: 'لغو رزرو',
    bookAgain: 'رزرو زمان دیگر',
    open: 'باز کردن رزروها',
    approve: 'تأیید',
    decline: 'رد کردن',
    orLink: 'اگر دکمه کار نکرد، این پیوند را باز کنید:',
    note: 'یادداشت',
  },
} as const;

/** The booking's start in a reader's language and zone. */
export function bookingWhen(start: Date, language: EmailLanguage, tz: string): string {
  return new Intl.DateTimeFormat(language === 'fa' ? 'fa-IR' : 'en-GB', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: tz,
  }).format(start);
}

const icsAttachment = (ics: string): NonNullable<Mail['attachments']> => [
  { filename: 'invite.ics', content: ics, contentType: 'text/calendar; method=PUBLISH' },
];

/** A guest's email. `link` is the cancel link (booked, requested, approved) or the booking page (expired, cancelled). */
export function guestBookingEmail(o: {
  language: EmailLanguage;
  kind: GuestMailKind;
  to: string;
  vars: Vars;
  appUrl: string;
  link?: string;
  ics?: string;
}): Mail {
  const w = GUEST[o.language][o.kind];
  const b = BUTTONS[o.language];
  const subject = w.subject(o.vars);
  const body = w.body(o.vars);
  const cancels = o.kind === 'booked' || o.kind === 'requested' || o.kind === 'approved';
  const button = o.link ? { label: cancels ? b.cancel : b.bookAgain, url: o.link, fallback: b.orLink } : undefined;
  const text = `${body}\n${button ? `\n${button.label}: ${button.url}\n` : ''}`;
  const html = emailHtml({
    language: o.language,
    appUrl: o.appUrl,
    title: subject,
    heading: subject,
    paragraphs: [body],
    ...(button && { button }),
  });
  return { to: o.to, subject, text, html, ...(o.ics && { attachments: icsAttachment(o.ics) }) };
}

/** The owner's email; a request carries Approve and Decline links. */
export function ownerBookingEmail(o: {
  language: EmailLanguage;
  kind: OwnerMailKind;
  to: string;
  vars: Vars;
  appUrl: string;
  answer?: { approve: string; decline: string };
  ics?: string;
}): Mail {
  const w = OWNER[o.language][o.kind];
  const b = BUTTONS[o.language];
  const subject = w.subject(o.vars);
  const paragraphs = [w.body(o.vars), ...(o.vars.note ? [`${b.note}: ${o.vars.note}`] : [])];
  const open = `${o.appUrl.replace(/\/+$/, '')}/booking`;
  const actions = o.answer && [
    { label: b.approve, url: o.answer.approve },
    { label: b.decline, url: o.answer.decline },
  ];
  const text = `${paragraphs.join('\n\n')}\n\n${actions ? actions.map((a) => `${a.label}: ${a.url}\n`).join('') : ''}${b.open}: ${open}\n`;
  const html = emailHtml({
    language: o.language,
    appUrl: o.appUrl,
    title: subject,
    heading: subject,
    paragraphs,
    ...(actions && { actions }),
    button: { label: b.open, url: open },
  });
  return { to: o.to, subject, text, html, ...(o.ics && { attachments: icsAttachment(o.ics) }) };
}

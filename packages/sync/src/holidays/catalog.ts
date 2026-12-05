// Public-holiday feeds people can subscribe to in one click. Plain data so it's easy to edit: add an
// entry with a stable id (it's what the API takes), names in every UI language, and where the data
// comes from. Prefer official sources with an open license.
export type HolidayFeed = {
  /** Stable id, used by the API. Never reuse one for a different feed. */
  id: string;
  /** ISO 3166-1 alpha-2 country code. */
  country: string;
  names: { en: string; fa: string };
  url: string;
  /** Who publishes the feed, and on what terms. */
  source: string;
};

export const HOLIDAY_CATALOG: readonly HolidayFeed[] = [
  {
    id: 'gb-eaw',
    country: 'GB',
    names: { en: 'UK bank holidays: England and Wales', fa: 'تعطیلات رسمی بریتانیا: انگلستان و ولز' },
    url: 'https://www.gov.uk/bank-holidays/england-and-wales.ics',
    source: 'GOV.UK, Open Government Licence v3.0',
  },
  {
    id: 'gb-sct',
    country: 'GB',
    names: { en: 'UK bank holidays: Scotland', fa: 'تعطیلات رسمی بریتانیا: اسکاتلند' },
    url: 'https://www.gov.uk/bank-holidays/scotland.ics',
    source: 'GOV.UK, Open Government Licence v3.0',
  },
  {
    id: 'gb-nir',
    country: 'GB',
    names: { en: 'UK bank holidays: Northern Ireland', fa: 'تعطیلات رسمی بریتانیا: ایرلند شمالی' },
    url: 'https://www.gov.uk/bank-holidays/northern-ireland.ics',
    source: 'GOV.UK, Open Government Licence v3.0',
  },
  {
    id: 'ir-en',
    country: 'IR',
    names: { en: 'Iran public holidays (English)', fa: 'تعطیلات رسمی ایران (انگلیسی)' },
    url: 'https://calendar.google.com/calendar/ical/en.ir%23holiday%40group.v.calendar.google.com/public/basic.ics',
    source: "Google Calendar's public holiday calendar, under Google's terms of service (no open license)",
  },
  {
    id: 'ir-fa',
    country: 'IR',
    names: { en: 'Iran public holidays (Persian)', fa: 'تعطیلات رسمی ایران (فارسی)' },
    url: 'https://calendar.google.com/calendar/ical/fa.ir%23holiday%40group.v.calendar.google.com/public/basic.ics',
    source: "Google Calendar's public holiday calendar, under Google's terms of service (no open license)",
  },
  {
    id: 'ca-fed',
    country: 'CA',
    names: { en: 'Canada: federal statutory holidays', fa: 'کانادا: تعطیلات رسمی فدرال' },
    url: 'https://canada-holidays.ca/ics/federal',
    source: 'canada-holidays.ca, compiled from federal and provincial law; open source under the MIT License',
  },
  {
    id: 'ca-ab',
    country: 'CA',
    names: { en: 'Canada holidays: Alberta', fa: 'تعطیلات کانادا: آلبرتا' },
    url: 'https://canada-holidays.ca/ics/AB',
    source: 'canada-holidays.ca, compiled from federal and provincial law; open source under the MIT License',
  },
  {
    id: 'ca-bc',
    country: 'CA',
    names: { en: 'Canada holidays: British Columbia', fa: 'تعطیلات کانادا: بریتیش کلمبیا' },
    url: 'https://canada-holidays.ca/ics/BC',
    source: 'canada-holidays.ca, compiled from federal and provincial law; open source under the MIT License',
  },
  {
    id: 'ca-mb',
    country: 'CA',
    names: { en: 'Canada holidays: Manitoba', fa: 'تعطیلات کانادا: مانیتوبا' },
    url: 'https://canada-holidays.ca/ics/MB',
    source: 'canada-holidays.ca, compiled from federal and provincial law; open source under the MIT License',
  },
  {
    id: 'ca-nb',
    country: 'CA',
    names: { en: 'Canada holidays: New Brunswick', fa: 'تعطیلات کانادا: نیوبرانزویک' },
    url: 'https://canada-holidays.ca/ics/NB',
    source: 'canada-holidays.ca, compiled from federal and provincial law; open source under the MIT License',
  },
  {
    id: 'ca-nl',
    country: 'CA',
    names: { en: 'Canada holidays: Newfoundland and Labrador', fa: 'تعطیلات کانادا: نیوفاندلند و لابرادور' },
    url: 'https://canada-holidays.ca/ics/NL',
    source: 'canada-holidays.ca, compiled from federal and provincial law; open source under the MIT License',
  },
  {
    id: 'ca-ns',
    country: 'CA',
    names: { en: 'Canada holidays: Nova Scotia', fa: 'تعطیلات کانادا: نوا اسکوشیا' },
    url: 'https://canada-holidays.ca/ics/NS',
    source: 'canada-holidays.ca, compiled from federal and provincial law; open source under the MIT License',
  },
  {
    id: 'ca-nt',
    country: 'CA',
    names: { en: 'Canada holidays: Northwest Territories', fa: 'تعطیلات کانادا: قلمروهای شمال غربی' },
    url: 'https://canada-holidays.ca/ics/NT',
    source: 'canada-holidays.ca, compiled from federal and provincial law; open source under the MIT License',
  },
  {
    id: 'ca-nu',
    country: 'CA',
    names: { en: 'Canada holidays: Nunavut', fa: 'تعطیلات کانادا: نوناووت' },
    url: 'https://canada-holidays.ca/ics/NU',
    source: 'canada-holidays.ca, compiled from federal and provincial law; open source under the MIT License',
  },
  {
    id: 'ca-on',
    country: 'CA',
    names: { en: 'Canada holidays: Ontario', fa: 'تعطیلات کانادا: انتاریو' },
    url: 'https://canada-holidays.ca/ics/ON',
    source: 'canada-holidays.ca, compiled from federal and provincial law; open source under the MIT License',
  },
  {
    id: 'ca-pe',
    country: 'CA',
    names: { en: 'Canada holidays: Prince Edward Island', fa: 'تعطیلات کانادا: جزیره پرنس ادوارد' },
    url: 'https://canada-holidays.ca/ics/PE',
    source: 'canada-holidays.ca, compiled from federal and provincial law; open source under the MIT License',
  },
  {
    id: 'ca-qc',
    country: 'CA',
    names: { en: 'Canada holidays: Quebec', fa: 'تعطیلات کانادا: کبک' },
    url: 'https://canada-holidays.ca/ics/QC',
    source: 'canada-holidays.ca, compiled from federal and provincial law; open source under the MIT License',
  },
  {
    id: 'ca-sk',
    country: 'CA',
    names: { en: 'Canada holidays: Saskatchewan', fa: 'تعطیلات کانادا: ساسکاچوان' },
    url: 'https://canada-holidays.ca/ics/SK',
    source: 'canada-holidays.ca, compiled from federal and provincial law; open source under the MIT License',
  },
  {
    id: 'ca-yt',
    country: 'CA',
    names: { en: 'Canada holidays: Yukon', fa: 'تعطیلات کانادا: یوکان' },
    url: 'https://canada-holidays.ca/ics/YT',
    source: 'canada-holidays.ca, compiled from federal and provincial law; open source under the MIT License',
  },
  {
    id: 'de-en',
    country: 'DE',
    names: { en: 'Germany public holidays', fa: 'تعطیلات رسمی آلمان' },
    url: 'https://calendar.google.com/calendar/ical/en.german%23holiday%40group.v.calendar.google.com/public/basic.ics',
    source: "Google Calendar's public holiday calendar, under Google's terms of service (no open license)",
  },
  {
    id: 'us-en',
    country: 'US',
    names: { en: 'US holidays and observances', fa: 'تعطیلات و مناسبت‌های آمریکا' },
    url: 'https://calendar.google.com/calendar/ical/en.usa%23holiday%40group.v.calendar.google.com/public/basic.ics',
    source: "Google Calendar's public holiday calendar, under Google's terms of service (no open license)",
  },
];

export const findHolidayFeed = (id: string): HolidayFeed | undefined => HOLIDAY_CATALOG.find((f) => f.id === id);

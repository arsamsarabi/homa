/** A booking type's public link. */
export const bookingLink = (origin: string, username: string, slug: string): string =>
  `${origin}/b/${encodeURIComponent(username)}/${encodeURIComponent(slug)}`;

/** A slug from a title: a-z, 0-9 and dashes, at most 60 characters. */
export const slugFrom = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');

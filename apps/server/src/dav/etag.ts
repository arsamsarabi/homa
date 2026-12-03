/** An ETag from a change number (null when the object doesn't exist). */
export const etagOf = (n: number | null | undefined): string | null => (n == null ? null : `"${n}"`);

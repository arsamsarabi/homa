// Fixed-window rate limits for the public guest routes.

/** Counts hits per key; returns false once a key passes `limit` within `windowMs`. */
// shortcut: per-process memory, so several API replicas each count separately; move to Postgres if Homa runs more than one.
export function fixedWindow(limit: number, windowMs: number): (key: string, now?: number) => boolean {
  const hits = new Map<string, { n: number; until: number }>();
  return (key: string, now: number = Date.now()): boolean => {
    const h = hits.get(key);
    if (!h || h.until <= now) {
      if (hits.size > 10_000) hits.clear();
      hits.set(key, { n: 1, until: now + windowMs });
      return true;
    }
    h.n += 1;
    return h.n <= limit;
  };
}

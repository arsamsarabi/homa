// Is a newer Homa release out? For the admin page's footer. Only the server asks GitHub (people's
// browsers never do), and it keeps the answer for hours. HOMA_UPDATE_CHECK=false turns it off.
import { log } from '@/log';

const RELEASES_URL = 'https://api.github.com/repos/arsamsarabi/homa/releases?per_page=30';
const FRESH_FOR_MS = 6 * 60 * 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 30 * 60 * 1000;

export type UpdateLevel = 'patch' | 'minor' | 'major' | 'breaking';
export type Update = { latest: string; level: UpdateLevel; url: string };
export type Release = { tag_name: string; body?: string | null; html_url: string; draft?: boolean };

/** `v1.2.3` or `1.2.3`. Anything else (such as `v1.2.3-rc.1`) is not a release we offer. */
export function parseVersion(v: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

const compare = (a: readonly number[], b: readonly number[]): number =>
  (a[0] ?? 0) - (b[0] ?? 0) || (a[1] ?? 0) - (b[1] ?? 0) || (a[2] ?? 0) - (b[2] ?? 0);

/** Release notes are the version's CHANGELOG section, so a `### Breaking` heading lands here. */
const isBreaking = (body: string): boolean => body.split('\n').some((l) => /^breaking/i.test(l.replace(/^[#\s]+/, '')));

/**
 * The newest release above `current`, and how big the jump is. A breaking release anywhere in
 * between makes the whole jump `breaking`, so skipping over one still warns.
 */
export function assessUpdate(current: string, releases: readonly Release[]): Update | null {
  const cur = parseVersion(current);
  // 0.0.0 is a build without HOMA_VERSION (development): nothing to compare.
  if (!cur || current === '0.0.0') return null;
  const newer = releases
    .filter((r) => !r.draft)
    .flatMap((r) => {
      const v = parseVersion(r.tag_name);
      return v && compare(v, cur) > 0 ? [{ r, v }] : [];
    });
  const top = newer.reduce<(typeof newer)[number] | null>((a, b) => (!a || compare(b.v, a.v) > 0 ? b : a), null);
  if (!top) return null;
  const level: UpdateLevel = newer.some(({ r }) => isBreaking(r.body ?? ''))
    ? 'breaking'
    : top.v[0] > cur[0]
      ? 'major'
      : top.v[1] > cur[1]
        ? 'minor'
        : 'patch';
  return { latest: top.r.tag_name.replace(/^v/, ''), level, url: top.r.html_url };
}

/**
 * A cached check against GitHub's releases. Concurrent callers share one fetch; a failure is
 * logged and answers "no update" for half an hour.
 */
export function createUpdateCheck(current: string, fetchReleases = defaultFetch): () => Promise<Update | null> {
  let cached: { until: number; value: Promise<Update | null> } | undefined;
  return () => {
    if (cached && Date.now() < cached.until) return cached.value;
    const entry = { until: Date.now() + FRESH_FOR_MS, value: Promise.resolve<Update | null>(null) };
    entry.value = fetchReleases().then(
      (releases) => assessUpdate(current, releases),
      (err: unknown) => {
        entry.until = Date.now() + RETRY_AFTER_FAILURE_MS;
        log.warn('update check: fetching GitHub releases failed', {
          error: err instanceof Error ? err.message : String(err),
        });
        return null;
      },
    );
    cached = entry;
    return entry.value;
  };
}

async function defaultFetch(): Promise<Release[]> {
  const res = await fetch(RELEASES_URL, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'Homa update check' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  return (await res.json()) as Release[];
}

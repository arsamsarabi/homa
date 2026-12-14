// Bounded GETs to an operator-configured host (Photon, OpenFreeMap). The client never supplies the
// URL: only a path on that host. Redirects must stay on the same origin. Timeouts and size caps
// always settle. Private addresses are allowed only when the operator pointed the host there.

import { UnavailableError, ValidationError } from '@homa/core';
import { assertPublicHost, isPublicAddress, pinnedFetch } from '@homa/sync';

export type HostPolicy = {
  timeoutMs: number;
  maxBytes: number;
  maxRedirects: number;
};

export const GEOCODER_POLICY: HostPolicy = { timeoutMs: 8_000, maxBytes: 256 * 1024, maxRedirects: 3 };
export const TILE_POLICY: HostPolicy = { timeoutMs: 8_000, maxBytes: 2 * 1024 * 1024, maxRedirects: 3 };
export const STYLE_POLICY: HostPolicy = { timeoutMs: 8_000, maxBytes: 1024 * 1024, maxRedirects: 3 };

const UA = { 'user-agent': 'Homa maps', accept: '*/*' };

/** Parses an operator URL: http(s) only, no userinfo. */
export function parseHostUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new ValidationError('The map or geocoder address is not a valid URL');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    throw new ValidationError('The map or geocoder address must be http or https');
  if (url.username || url.password) throw new ValidationError('Map and geocoder addresses cannot include a password');
  return url;
}

/** A path the client may ask the proxy for: absolute, no parent segments, same host when resolved. */
export function assetUrl(origin: URL, path: string): URL {
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\') || path.includes('..'))
    throw new ValidationError('That map path is not allowed');
  const url = new URL(path, origin);
  if (url.origin !== origin.origin) throw new ValidationError('That map path is not allowed');
  return url;
}

async function pinFor(url: URL): Promise<string | undefined> {
  // Operator-configured hosts may be on a private network (a local Photon). Public hosts still pin.
  try {
    return await assertPublicHost(url, false);
  } catch {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const { lookup } = await import('node:dns/promises');
    const { isIP } = await import('node:net');
    let addresses: string[];
    if (isIP(host)) addresses = [host];
    else {
      try {
        addresses = (await lookup(host, { all: true, verbatim: true })).map((a) => a.address);
      } catch {
        throw new UnavailableError("Couldn't reach the map server");
      }
    }
    if (!addresses.length) throw new UnavailableError("Couldn't reach the map server");
    // Private is allowed only because the operator set this host; still pin the resolved address.
    if (addresses.every(isPublicAddress)) return addresses[0];
    return isIP(host) ? undefined : addresses[0];
  }
}

async function readCapped(res: Response, maxBytes: number): Promise<Uint8Array> {
  const tooLarge = (): UnavailableError => new UnavailableError('The map server sent too much data');
  if (Number(res.headers.get('content-length')) > maxBytes) throw tooLarge();
  if (!res.body) return new Uint8Array();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

/** GET `url` if it stays on `origin`. Returns the body bytes and content type. */
export async function fetchOnHost(
  origin: URL,
  url: URL,
  policy: HostPolicy,
): Promise<{ bytes: Uint8Array; contentType: string | null }> {
  if (url.origin !== origin.origin) throw new ValidationError('That map path is not allowed');
  const signal = AbortSignal.timeout(policy.timeoutMs);
  let current = url;
  try {
    for (let hop = 0; ; hop++) {
      const address = await pinFor(current);
      const res = await pinnedFetch(current, address, { headers: UA, redirect: 'manual', signal });
      const location = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && location) {
        await res.body?.cancel();
        if (hop >= policy.maxRedirects) throw new UnavailableError('The map server redirected too many times');
        const next = new URL(location, current);
        if (next.origin !== origin.origin) throw new UnavailableError("Couldn't reach the map server");
        current = next;
        continue;
      }
      if (!res.ok) {
        await res.body?.cancel();
        throw new UnavailableError(`The map server answered ${res.status}`);
      }
      return { bytes: await readCapped(res, policy.maxBytes), contentType: res.headers.get('content-type') };
    }
  } catch (err) {
    if (err instanceof ValidationError || err instanceof UnavailableError) throw err;
    if (signal.aborted) throw new UnavailableError('The map server did not answer in time');
    throw new UnavailableError("Couldn't reach the map server");
  }
}

export const decodeText = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

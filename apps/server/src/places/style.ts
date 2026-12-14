// Rewrites an OpenFreeMap (or operator) style so MapLibre loads tiles, glyphs and sprites through
// Homa. Only URLs on the configured tile origin are rewritten; anything else is left out.
export function rewriteStyle(style: unknown, tileOrigin: URL, proxyPrefix: string): unknown {
  return rewrite(style, tileOrigin.origin, proxyPrefix);
}

function rewrite(value: unknown, origin: string, prefix: string): unknown {
  if (typeof value === 'string') return rewriteUrl(value, origin, prefix);
  if (Array.isArray(value)) return value.map((v) => rewrite(v, origin, prefix));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      // MapLibre appends .json and .png to the sprite URL. A query string cannot take that suffix.
      out[k] = k === 'sprite' && typeof v === 'string' ? rewriteSprite(v, origin, prefix) : rewrite(v, origin, prefix);
    }
    return out;
  }
  return value;
}

function rewriteSprite(value: string, origin: string, prefix: string): string {
  if (!/^https?:\/\//i.test(value)) return value;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return value;
  }
  if (url.origin !== origin) return '';
  const base = prefix.endsWith('/asset') ? `${prefix.slice(0, -'/asset'.length)}/sprite` : `${prefix}/sprite`;
  return `${base}${url.pathname}`;
}

function rewriteUrl(value: string, origin: string, prefix: string): string {
  if (!/^https?:\/\//i.test(value)) return value;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return value;
  }
  if (url.origin !== origin) return '';
  // The URL parser already encodes {fontstack}. Decode once, then encode for the query.
  let path = `${url.pathname}${url.search}`;
  try {
    path = decodeURIComponent(path);
  } catch {
    // A broken escape stays as the parser left it.
  }
  // Keep MapLibre placeholders such as {fontstack} so the client can fill them in.
  const encoded = encodeURIComponent(path).replaceAll('%7B', '{').replaceAll('%7D', '}');
  return `${prefix}?path=${encoded}`;
}

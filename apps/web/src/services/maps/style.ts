/** MapLibre rejects a relative sprite URL. Prefix this app's map paths with the page origin. */
export function absoluteMapStyle(style: unknown, origin: string): unknown {
  if (typeof style === 'string') return style.startsWith('/api/') ? `${origin}${style}` : style;
  if (Array.isArray(style)) return style.map((value) => absoluteMapStyle(value, origin));
  if (style && typeof style === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(style)) out[key] = absoluteMapStyle(value, origin);
    return out;
  }
  return style;
}

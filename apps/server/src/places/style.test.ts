import { expect, test } from 'bun:test';
import { rewriteStyle } from './style';

const origin = new URL('https://tiles.openfreemap.org');

test('rewrites tile, glyph and sprite URLs onto the Homa proxy', () => {
  const out = rewriteStyle(
    {
      sources: { openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      sprite: 'https://tiles.openfreemap.org/sprites/ofm',
      other: 'https://evil.example/x',
    },
    origin,
    '/api/maps/asset',
  ) as Record<string, unknown>;
  expect((out.sources as { openmaptiles: { url: string } }).openmaptiles.url).toBe('/api/maps/asset?path=%2Fplanet');
  expect(out.glyphs).toBe('/api/maps/asset?path=%2Ffonts%2F{fontstack}%2F{range}.pbf');
  expect(out.sprite).toBe('/api/maps/asset?path=%2Fsprites%2Fofm');
  expect(out.other).toBe('');
});

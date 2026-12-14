import { expect, test } from 'bun:test';
import { absoluteMapStyle } from './style';

test('map style paths become absolute so MapLibre can load the sprite', () => {
  const style = absoluteMapStyle(
    {
      sprite: '/api/maps/asset?path=%2Fsprites%2Fofm',
      glyphs: '/api/maps/asset?path=%2Ffonts%2F{fontstack}%2F{range}.pbf',
      sources: { openmaptiles: { type: 'vector', url: '/api/maps/asset?path=%2Fplanet' } },
      other: 'https://tiles.example/x',
    },
    'http://localhost:5180',
  ) as {
    sprite: string;
    glyphs: string;
    sources: { openmaptiles: { url: string } };
    other: string;
  };
  expect(style.sprite).toBe('http://localhost:5180/api/maps/asset?path=%2Fsprites%2Fofm');
  expect(style.glyphs).toBe('http://localhost:5180/api/maps/asset?path=%2Ffonts%2F{fontstack}%2F{range}.pbf');
  expect(style.sources.openmaptiles.url).toBe('http://localhost:5180/api/maps/asset?path=%2Fplanet');
  expect(style.other).toBe('https://tiles.example/x');
});

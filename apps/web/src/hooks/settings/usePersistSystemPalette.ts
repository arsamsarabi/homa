import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { homaClient, unwrap } from '@/api';
import { type Settings, SettingsSchema } from '@/schemas';
import type { PalettePreference, Scheme } from '@/services/palettes';
import { settingsQuery } from './settings-query';

/** Saves Homa light or dark once when the account still has the old System preference. */
export function usePersistSystemPalette(
  enabled: boolean,
  palette: PalettePreference | undefined,
  scheme: Scheme,
): void {
  const qc = useQueryClient();
  const started = useRef(false);
  useEffect(() => {
    if (!enabled || started.current || palette !== 'system') return;
    started.current = true;
    const next = scheme === 'dark' ? 'homa-dark' : 'homa-light';
    void unwrap(homaClient.PATCH('/settings', { body: { palette: next } }))
      .then((raw) => {
        const saved = SettingsSchema.parse(raw);
        qc.setQueryData(settingsQuery.queryKey, (cur: Settings | undefined) =>
          !cur || cur.palette === 'system' ? saved : cur,
        );
      })
      .catch((err: unknown) => {
        console.error(err);
      });
  }, [enabled, palette, scheme, qc]);
}

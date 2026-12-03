// The command palette's search (9a): as you type (debounced), your events, tasks and routines in
// their own groups, and "Search for “…”", which opens the search page.

import { useDebouncedValue } from '@mantine/hooks';
import type { SpotlightActionGroupData } from '@mantine/spotlight';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { SEARCH_MIN_LENGTH, useHitWhen, useOpenSearchHit, useSearchResults } from '@/hooks/search';
import { SEARCH_TYPES, type SearchHit } from '@/schemas';

/** Ids of search actions start with this, so the palette's filter keeps them (the server matched them). */
export const SEARCH_ACTION_PREFIX = 'search:';

const GROUPS = [
  ['event', 'search.events'],
  ['task', 'search.tasks'],
  ['routine', 'search.routines'],
] as const;

export function useSearchCommands(query: string): SpotlightActionGroupData[] {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [debounced] = useDebouncedValue(query.trim(), 200);
  const results = useSearchResults(debounced, SEARCH_TYPES);
  const open = useOpenSearchHit();
  const when = useHitWhen();
  const q = query.trim();
  if (q.length < SEARCH_MIN_LENGTH) return [];

  const hits: SearchHit[] = debounced.length >= SEARCH_MIN_LENGTH ? (results.data ?? []) : [];
  const groups = GROUPS.map(([type, label]) => ({
    group: t(label),
    actions: hits
      .filter((h) => h.type === type)
      .map((h) => ({
        id: `${SEARCH_ACTION_PREFIX}${h.type}:${h.id}`,
        label: h.title,
        description: when(h) ?? h.snippet ?? undefined,
        onClick: (): void => open(h),
      })),
  })).filter((g) => g.actions.length > 0);
  return [
    {
      group: t('search.title'),
      actions: [
        {
          id: `${SEARCH_ACTION_PREFIX}page`,
          label: t('search.searchFor', { q }),
          onClick: (): void => void navigate({ to: '/search', search: { q } }),
        },
      ],
    },
    ...groups,
  ];
}

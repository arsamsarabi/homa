// The search page's state: the query (typed here, kept in the URL after a 200 ms pause) and the
// type filter (?types=events,tasks; none or all means every type).
import { useDebouncedValue } from '@mantine/hooks';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { SEARCH_TYPES, type SearchPageSearch, type SearchType } from '@/schemas';

export type SearchPageState = {
  text: string;
  setText: (text: string) => void;
  /** The query the results are for: the URL's. */
  q: string;
  types: SearchType[];
  setTypes: (types: string[]) => void;
};

export function useSearchPage(): SearchPageState {
  const search = useSearch({ from: '/_app/search' });
  const navigate = useNavigate({ from: '/search' });
  const q = search.q ?? '';
  const types = search.types ? SEARCH_TYPES.filter((x) => search.types?.split(',').includes(x)) : [...SEARCH_TYPES];
  const [text, setText] = useState(q);
  const [debounced] = useDebouncedValue(text, 200);

  useEffect(() => {
    if (debounced.trim() !== q.trim())
      void navigate({
        search: (s: SearchPageSearch): SearchPageSearch => ({ ...s, q: debounced.trim() || undefined }),
        replace: true,
      });
  }, [debounced, q, navigate]);

  return {
    text,
    setText,
    q,
    types,
    setTypes: (next: string[]): void => {
      const picked = SEARCH_TYPES.filter((x) => next.includes(x));
      const all = picked.length === 0 || picked.length === SEARCH_TYPES.length;
      void navigate({
        search: (s: SearchPageSearch): SearchPageSearch => ({ ...s, types: all ? undefined : picked.join(',') }),
        replace: true,
      });
    },
  };
}

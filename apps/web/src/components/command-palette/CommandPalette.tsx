import {
  isActionsGroup,
  Spotlight,
  type SpotlightActionData,
  type SpotlightActionGroupData,
  type SpotlightFilterFunction,
} from '@mantine/spotlight';
import { IconSearch } from '@tabler/icons-react';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';

export type CommandPaletteProps = {
  actions: (SpotlightActionData | SpotlightActionGroupData)[];
  query: string;
  onQueryChange: (query: string) => void;
  /** Actions whose id starts with this were found by search and are always shown. */
  keepPrefix: string;
};

/** The command palette (⌘K / Ctrl K): search your things and run any action. */
export function CommandPalette({ actions, query, onQueryChange, keepPrefix }: CommandPaletteProps): JSX.Element {
  const { t } = useTranslation();
  // Commands match on their label; search results already matched on the server (prefixes, typos).
  const filter: SpotlightFilterFunction = (q: string, list: Parameters<SpotlightFilterFunction>[1]) => {
    const needle = q.trim().toLowerCase();
    const keep = (a: SpotlightActionData): boolean =>
      a.id.startsWith(keepPrefix) || `${a.label ?? ''} ${a.description ?? ''}`.toLowerCase().includes(needle);
    return list
      .map((a) => (isActionsGroup(a) ? { ...a, actions: a.actions.filter(keep) } : a))
      .filter((a) => (isActionsGroup(a) ? a.actions.length > 0 : keep(a)));
  };
  return (
    <Spotlight
      actions={actions}
      query={query}
      onQueryChange={onQueryChange}
      filter={filter}
      shortcut="mod + K"
      nothingFound={t('palette.nothingFound')}
      highlightQuery
      searchProps={{ leftSection: <IconSearch size={18} aria-hidden />, placeholder: t('palette.placeholder') }}
    />
  );
}

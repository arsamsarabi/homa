import { Alert, Button, Group, Modal, Select, Stack, Text } from '@mantine/core';
import { type JSX, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCalendars } from '@/hooks/calendar';
import { type FinalizePick, usePollMutations } from '@/hooks/polls';
import { useHomeZone } from '@/hooks/settings';
import type { Poll } from '@/schemas';
import { isWritableCalendar } from '@/services/calendar-sharing';
import { candidateLabel, slotLabel } from '@/services/polls';
import { useAnnouncer } from '@/stores';

export type FinalizeModalProps = { poll: Poll; pick: FinalizePick | undefined; onClose: () => void };

/** What a pick shows: its label, whether it's recommended, and how many others get a copy. */
type Picked = { label: string; eligible: boolean; others: number };

/**
 * Confirms the chosen time (or trip) and the calendar for the event; everyone who ranked it, or is
 * free or maybe for it, gets a copy.
 */
export function FinalizeModal({ poll, pick, onClose }: FinalizeModalProps): JSX.Element {
  const { t, i18n } = useTranslation();
  const tz = useHomeZone();
  const calendars = useCalendars();
  const { finalize } = usePollMutations();
  const announce = useAnnouncer((s) => s.announce);
  const writable = (calendars.data ?? []).filter(isWritableCalendar);
  const [calendarId, setCalendarId] = useState<string | null>(null);
  useEffect(() => setCalendarId(poll.calendarId ?? writable[0]?.id ?? null), [pick, calendars.data]);

  const others = (ids: string[]): number => ids.filter((id) => id !== poll.me.participantId).length;
  const picked = ((): Picked | null => {
    if (!pick) return null;
    if ('slotId' in pick) {
      const slot = poll.slots.find((s) => s.id === pick.slotId);
      const r = poll.results.find((x) => x.slotId === pick.slotId);
      return slot
        ? {
            label: slotLabel(slot.start, slot.end, i18n.language, tz),
            eligible: r?.eligible ?? true,
            others: others(r?.canMake ?? []),
          }
        : null;
    }
    const c = poll.candidates.find((x) => x.start === pick.start && (x.nights ?? undefined) === pick.nights);
    return c
      ? {
          label: candidateLabel(poll, c, i18n.language, tz),
          eligible: c.eligible,
          others: others([...c.free, ...c.maybe]),
        }
      : null;
  })();

  return (
    <Modal opened={Boolean(picked)} onClose={onClose} title={t('polls.finalizeTitle')}>
      {pick && picked && (
        <Stack>
          <Text fw={600}>{picked.label}</Text>
          {!picked.eligible && <Alert color="yellow">{t('polls.notRecommended')}</Alert>}
          <Select
            label={t('polls.fields.calendar')}
            data={writable.map((c) => ({ value: c.id, label: c.name }))}
            value={calendarId}
            onChange={setCalendarId}
            allowDeselect={false}
          />
          <Text size="sm">{t('polls.copies', { count: picked.others })}</Text>
          {finalize.error && (
            <Alert color="red" role="alert">
              {finalize.error.message}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button
              disabled={!calendarId}
              loading={finalize.isPending}
              onClick={(): void => {
                if (!calendarId) return;
                finalize.mutate(
                  { id: poll.id, calendarId, ...pick },
                  {
                    onSuccess: (): void => {
                      announce(t('polls.finalized', { title: poll.title }));
                      onClose();
                    },
                  },
                );
              }}
            >
              {t('polls.setTime')}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}

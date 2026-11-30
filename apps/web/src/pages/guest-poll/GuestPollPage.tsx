import { Alert, Anchor, Button, Loader, Paper, Stack, Text, TextInput, Title } from '@mantine/core';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { type ChangeEvent, type FormEvent, type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api';
import { QueryErrorAlert } from '@/components';
import { useGuestMutations, useGuestPoll } from '@/hooks/polls';
import { type BallotAnswer, BallotForm } from '@/pages/polls';
import type { GuestPoll } from '@/schemas';
import { slotLabel } from '@/services/polls';
import { browserTimeZone } from '@/services/zones';
import { GuestLayout } from './GuestLayout';

/** A guest's personal poll link: their name first, then the poll and their ballot. No session needed. */
export function GuestPollPage(): JSX.Element {
  const { t } = useTranslation();
  const { token } = useParams({ from: '/p/$token' });
  const { joined } = useSearch({ from: '/p/$token' });
  const poll = useGuestPoll(token);
  const dead = poll.error instanceof ApiError && poll.error.status === 404;
  return (
    <GuestLayout>
      {joined && (
        <Alert color="primary" variant="light">
          {t('guestPoll.bookmark')}
        </Alert>
      )}
      {poll.isPending && <Loader size="sm" aria-label={t('common.loading')} />}
      {dead && <Text>{t('guestPoll.dead')}</Text>}
      {poll.error && !dead && (
        <QueryErrorAlert title={t('polls.loadFailed')} error={poll.error} onRetry={(): void => void poll.refetch()} />
      )}
      {poll.data &&
        (poll.data.guest.name === null ? (
          <NameStep token={token} />
        ) : (
          <GuestPollDetails token={token} poll={poll.data} />
        ))}
    </GuestLayout>
  );
}

function NameStep({ token }: { token: string }): JSX.Element {
  const { t } = useTranslation();
  const { name } = useGuestMutations(token);
  const [value, setValue] = useState('');
  const submit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    name.mutate(value.trim());
  };
  return (
    <form onSubmit={submit}>
      <Stack>
        <Title order={1}>{t('guestPoll.namePrompt')}</Title>
        <TextInput
          label={t('auth.name')}
          description={t('guestPoll.nameHint')}
          required
          maxLength={80}
          value={value}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => setValue(e.currentTarget.value)}
        />
        {name.error && (
          <Alert color="red" role="alert">
            {t('polls.actionFailed', { message: name.error.message })}
          </Alert>
        )}
        <Button type="submit" loading={name.isPending}>
          {t('guestPoll.continue')}
        </Button>
      </Stack>
    </form>
  );
}

function GuestPollDetails({ token, poll }: { token: string; poll: GuestPoll }): JSX.Element {
  const { t, i18n } = useTranslation();
  const m = useGuestMutations(token);
  const tz = browserTimeZone();
  const final = poll.slots.find((s) => s.id === poll.finalSlotId);
  const responded = poll.participants.find((x) => x.id === poll.me.participantId)?.responded ?? false;
  const save = (b: BallotAnswer): Promise<void> =>
    m.answer.mutateAsync({ ranked: b.ranked, cannot: b.cannot }).then(() => undefined);
  return (
    <Stack>
      <Stack gap={4}>
        <Title order={1}>{poll.title}</Title>
        <Text c="dimmed">{t('guestPoll.from', { organizer: poll.organizer.name })}</Text>
        {poll.location && <Text size="sm">{poll.location}</Text>}
        {poll.description && <Text size="sm">{poll.description}</Text>}
      </Stack>
      {poll.status === 'open' && (
        <BallotForm poll={poll} tz={tz} withHolds={false} saving={m.answer.isPending} onSave={save} />
      )}
      {poll.status === 'closed' && <Text>{t('guestPoll.closed')}</Text>}
      {poll.status === 'cancelled' && <Text>{t('guestPoll.cancelled')}</Text>}
      {poll.status === 'finalized' && final && (
        <Stack gap="xs">
          <Text>
            {t('guestPoll.setFor', {
              title: poll.title,
              when: slotLabel(final.start, final.end, i18n.language, tz),
            })}
          </Text>
          <Anchor href={`/api/guest/polls/${encodeURIComponent(token)}/event.ics`}>
            {t('guestPoll.addToCalendar')}
          </Anchor>
        </Stack>
      )}
      {responded && poll.guest.canRegister && (
        <Paper withBorder p="md">
          <Stack gap="sm" align="flex-start">
            <Text fw={600}>{t('guestPoll.keepTitle')}</Text>
            <Button
              variant="light"
              renderRoot={(props: Record<string, unknown>): JSX.Element => (
                <Link to="/sign-up" search={{ invite: token }} {...props} />
              )}
            >
              {t('guestPoll.createAccount')}
            </Button>
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}

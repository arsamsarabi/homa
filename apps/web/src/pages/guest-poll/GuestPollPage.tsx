import { Alert, Anchor, Button, Loader, Paper, Stack, Text, TextInput, Title } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { type ChangeEvent, type FormEvent, type JSX, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api';
import { LocationPreview, QueryErrorAlert } from '@/components';
import type { PaintMark } from '@/hooks/polls';
import { useGuestMutations, useGuestPoll } from '@/hooks/polls';
import { type BallotAnswer, BallotForm, PaintBallot, PollViews } from '@/pages/polls';
import type { GuestPoll } from '@/schemas';
import { finalLabel } from '@/services/polls';
import { browserTimeZone } from '@/services/zones';
import { GuestLayout } from './GuestLayout';

/** A guest's personal poll link: their name first, then the poll and their ballot. No session needed. */
export function GuestPollPage(): JSX.Element {
  const { t } = useTranslation();
  const { token } = useParams({ from: '/p/$token' });
  const { joined } = useSearch({ from: '/p/$token' });
  const poll = useGuestPoll(token);
  const dead = poll.error instanceof ApiError && poll.error.status === 404;
  const [named, setNamed] = useState(false);
  return (
    <GuestLayout>
      {joined && (
        <Alert color="primary" variant="light" role="status">
          {t('guestPoll.bookmark')}
          {joined === 'email' && ` ${t('guestPoll.emailed')}`}
        </Alert>
      )}
      {poll.isPending && <Loader size="sm" aria-label={t('common.loading')} />}
      {dead && <Text>{t('guestPoll.dead')}</Text>}
      {poll.error && !dead && (
        <QueryErrorAlert title={t('polls.loadFailed')} error={poll.error} onRetry={(): void => void poll.refetch()} />
      )}
      {poll.data &&
        (poll.data.guest.name === null ? (
          <NameStep token={token} onNamed={(): void => setNamed(true)} />
        ) : (
          <GuestPollDetails token={token} poll={poll.data} focusTitle={named || Boolean(joined)} />
        ))}
    </GuestLayout>
  );
}

function NameStep({ token, onNamed }: { token: string; onNamed: () => void }): JSX.Element {
  const { t } = useTranslation();
  const { name } = useGuestMutations(token);
  const [value, setValue] = useState('');
  const submit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    name.mutate(value.trim(), { onSuccess: onNamed });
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
          <Alert color="red" role="alert" icon={<IconAlertTriangle size={18} aria-hidden />}>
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

function GuestPollDetails({
  token,
  poll,
  focusTitle,
}: {
  token: string;
  poll: GuestPoll;
  /** Move focus to the title, when the page changed under the guest (after naming or joining). */
  focusTitle: boolean;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusTitle) title.current?.focus();
  }, [focusTitle]);
  const view = useSearch({ from: '/p/$token' }).view ?? 'best';
  const m = useGuestMutations(token);
  const tz = browserTimeZone();
  const final = poll.status === 'finalized' ? finalLabel(poll, i18n.language, tz) : null;
  const painted = poll.mode !== 'slots';
  const responded = poll.participants.find((x) => x.id === poll.me.participantId)?.responded ?? false;
  const save = (b: BallotAnswer): Promise<void> =>
    m.answer.mutateAsync({ ranked: b.ranked, cannot: b.cannot }).then(() => undefined);
  return (
    <Stack>
      <Stack gap={4}>
        <Title order={1} ref={title} tabIndex={-1}>
          {poll.title}
        </Title>
        <Text c="dimmed">{t('guestPoll.from', { organizer: poll.organizer.name })}</Text>
        {poll.location && <Text size="sm">{poll.location}</Text>}
        <LocationPreview location={poll.location} lat={poll.locationLat} lng={poll.locationLng} />
        {poll.description && <Text size="sm">{poll.description}</Text>}
      </Stack>
      {poll.status === 'open' &&
        (painted ? (
          <PaintBallot
            poll={poll}
            saving={m.mark.isPending}
            onSave={(marks: PaintMark[]): Promise<void> => m.mark.mutateAsync(marks).then(() => undefined)}
          />
        ) : (
          <BallotForm poll={poll} tz={tz} withHolds={false} saving={m.answer.isPending} onSave={save} />
        ))}
      {poll.status === 'closed' && <Text>{t('guestPoll.closed')}</Text>}
      {poll.status === 'cancelled' && <Text>{t('guestPoll.cancelled')}</Text>}
      {final && (
        <Stack gap="xs">
          <Text>
            {t('guestPoll.setFor', {
              title: poll.title,
              when: final,
            })}
          </Text>
          <Anchor href={`/api/guest/polls/${encodeURIComponent(token)}/event.ics`}>
            {t('guestPoll.addToCalendar')}
          </Anchor>
        </Stack>
      )}
      {poll.status !== 'draft' && <PollViews poll={poll} tz={tz} view={view} guest />}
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

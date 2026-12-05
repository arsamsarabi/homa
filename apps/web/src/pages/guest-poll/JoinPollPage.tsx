import { Alert, Button, Loader, Stack, Text, TextInput, Title } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { useNavigate, useParams } from '@tanstack/react-router';
import { type ChangeEvent, type FormEvent, type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api';
import { QueryErrorAlert } from '@/components';
import { useJoinInfo, useJoinPoll } from '@/hooks/polls';
import type { PollJoinInfo, PollStatus } from '@/schemas';
import { GuestLayout } from './GuestLayout';

/** What the page says instead of the form once the poll is no longer open (a draft has no live share link). */
const STATE_TEXT: Record<Exclude<PollStatus, 'open'>, string> = {
  draft: 'guestPoll.dead',
  closed: 'guestPoll.closed',
  finalized: 'guestPoll.finalized',
  cancelled: 'guestPoll.cancelled',
};

/** Joining a poll from its share link: which poll it is, then a name and an optional email. */
export function JoinPollPage(): JSX.Element {
  const { t } = useTranslation();
  const { token } = useParams({ from: '/p/join/$token' });
  const info = useJoinInfo(token);
  const dead = info.error instanceof ApiError && info.error.status === 404;
  const status = info.data?.status;
  const state = status && status !== 'open' ? status : null;
  return (
    <GuestLayout>
      {info.isPending && <Loader size="sm" aria-label={t('common.loading')} />}
      {dead && <Text>{t('guestPoll.dead')}</Text>}
      {info.error && !dead && (
        <QueryErrorAlert title={t('polls.loadFailed')} error={info.error} onRetry={(): void => void info.refetch()} />
      )}
      {info.data && state && (
        <Stack>
          <Title order={1}>{info.data.title}</Title>
          <Text>{t(STATE_TEXT[state])}</Text>
        </Stack>
      )}
      {info.data && !state && <JoinForm token={token} info={info.data} />}
    </GuestLayout>
  );
}

function JoinForm({ token, info }: { token: string; info: PollJoinInfo }): JSX.Element {
  const { t } = useTranslation();
  const join = useJoinPoll(token);
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const submit = async (e: FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    try {
      const joined = await join.mutateAsync({ name: name.trim(), email: email.trim() || undefined });
      await navigate({
        to: '/p/$token',
        params: { token: joined.token },
        search: { joined: joined.emailed ? 'email' : 'plain' },
      });
    } catch {
      // The mutation's error shows below the form.
    }
  };
  return (
    <form onSubmit={(e: FormEvent<HTMLFormElement>): void => void submit(e)}>
      <Stack>
        <Stack gap={4}>
          <Title order={1}>{t('guestPoll.joinTitle', { title: info.title })}</Title>
          <Text c="dimmed">{t('guestPoll.from', { organizer: info.organizer })}</Text>
        </Stack>
        <TextInput
          label={t('auth.name')}
          description={t('guestPoll.nameHint')}
          required
          maxLength={80}
          value={name}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => setName(e.currentTarget.value)}
        />
        <TextInput
          type="email"
          label={t('guestPoll.emailOptional')}
          description={t('guestPoll.emailHint')}
          value={email}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => setEmail(e.currentTarget.value)}
        />
        {join.error && (
          <Alert color="red" role="alert" icon={<IconAlertTriangle size={18} aria-hidden />}>
            {join.error instanceof ApiError && join.error.status === 404
              ? t('guestPoll.dead')
              : join.error instanceof ApiError && join.error.status === 429
                ? t('guestPoll.tooMany')
                : t('polls.actionFailed', { message: join.error.message })}
          </Alert>
        )}
        <Button type="submit" loading={join.isPending}>
          {t('guestPoll.continue')}
        </Button>
      </Stack>
    </form>
  );
}

import { Alert, Button, Stack, TextInput, Title } from '@mantine/core';
import { useNavigate, useParams } from '@tanstack/react-router';
import { type ChangeEvent, type FormEvent, type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api';
import { useJoinPoll } from '@/hooks/polls';
import { GuestLayout } from './GuestLayout';

/** Joining a poll from its share link: a name and an optional email, then the new personal link. */
export function JoinPollPage(): JSX.Element {
  const { t } = useTranslation();
  const { token } = useParams({ from: '/p/join/$token' });
  const join = useJoinPoll(token);
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const submit = async (e: FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    try {
      const personal = await join.mutateAsync({ name: name.trim(), email: email.trim() || undefined });
      await navigate({ to: '/p/$token', params: { token: personal }, search: { joined: email ? 'email' : 'plain' } });
    } catch {
      // The mutation's error shows below the form.
    }
  };
  return (
    <GuestLayout>
      <form onSubmit={(e: FormEvent<HTMLFormElement>): void => void submit(e)}>
        <Stack>
          <Title order={1}>{t('guestPoll.joinTitle')}</Title>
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
            <Alert color="red" role="alert">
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
    </GuestLayout>
  );
}

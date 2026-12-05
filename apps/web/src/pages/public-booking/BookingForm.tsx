import { Alert, Button, Group, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { type ChangeEvent, type FormEvent, type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api';

type Props = {
  when: string;
  busy: boolean;
  error: Error | null;
  onBack: () => void;
  onSubmit: (v: { name: string; email: string; note: string }) => void;
};

/** The guest's name, email and an optional note for the chosen time. */
export function BookingForm({ when, busy, error, onBack, onSubmit }: Props): JSX.Element {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    onSubmit({ name: name.trim(), email: email.trim(), note: note.trim() });
  };
  const taken = error instanceof ApiError && error.status === 409;
  return (
    <form onSubmit={submit} aria-labelledby="booking-form-title">
      <Stack>
        <Text fw={600} id="booking-form-title">
          {when}
        </Text>
        <TextInput
          label={t('publicBooking.name')}
          required
          maxLength={100}
          autoComplete="name"
          data-autofocus
          value={name}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => setName(e.currentTarget.value)}
        />
        <TextInput
          label={t('publicBooking.email')}
          description={t('publicBooking.emailHint')}
          type="email"
          required
          maxLength={254}
          autoComplete="email"
          dir="ltr"
          value={email}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => setEmail(e.currentTarget.value)}
        />
        <Textarea
          label={t('publicBooking.note')}
          autosize
          minRows={2}
          maxLength={1000}
          value={note}
          onChange={(e: ChangeEvent<HTMLTextAreaElement>): void => setNote(e.currentTarget.value)}
        />
        {error && (
          <Alert color="red" role="alert" icon={<IconAlertTriangle size={18} aria-hidden />}>
            {taken ? t('publicBooking.taken') : t('publicBooking.failed', { message: error.message })}
          </Alert>
        )}
        <Group justify="space-between">
          <Button variant="default" onClick={onBack}>
            {t('publicBooking.back')}
          </Button>
          <Button type="submit" loading={busy} disabled={!name.trim() || !email.trim()}>
            {t('publicBooking.book')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

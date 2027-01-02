import { Button, Group, Loader, Stack, Text, TextInput, Title } from '@mantine/core';
import type { FormEvent, JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { useFamily, useFamilyActions } from '@/hooks/billing';
import { useSession } from '@/hooks/session';
import { isolate } from '@/lib/i18n';

/** The family's seats: invites and members for the owner; who pays, and leaving, for a member. */
export function FamilyPanel(): JSX.Element {
  const { t } = useTranslation();
  const family = useFamily();
  const { invite, revoke, remove } = useFamilyActions();
  const me = useSession().data?.user.id;
  const error = family.error ?? invite.error ?? revoke.error ?? remove.error;
  const send = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    const form = e.currentTarget;
    invite.mutate(String(new FormData(form).get('email') ?? ''), { onSuccess: (): void => form.reset() });
  };
  const data = family.data;
  return (
    <Stack component="section" gap="sm" aria-labelledby="family-plan">
      <Title order={3} size="h5" id="family-plan">
        {t('billing.family.title')}
      </Title>
      {family.isPending && <Loader size="sm" aria-label={t('common.loading')} />}
      {error && (
        <Text size="sm" c="red" role="alert">
          {t('billing.failed', { message: error.message })}
        </Text>
      )}
      {data?.role === 'member' && me && (
        <>
          <Text size="sm">
            {t('billing.family.memberOf', {
              name: isolate(data.owner?.name ?? ''),
              email: isolate(data.owner?.email ?? ''),
            })}
          </Text>
          <Group>
            <Button variant="default" loading={remove.isPending} onClick={(): void => remove.mutate(me)}>
              {t('billing.family.leave')}
            </Button>
          </Group>
        </>
      )}
      {data?.role === 'owner' && (
        <>
          {/* The owner takes one of the seats. */}
          <Text size="sm">{t('billing.family.seats', { used: data.members.length + 1, total: data.seats })}</Text>
          {data.members.map((m) => (
            <Group key={m.id} justify="space-between">
              <Text size="sm">
                {isolate(m.name)} · {isolate(m.email)}
              </Text>
              <Button
                size="xs"
                variant="subtle"
                color="red"
                aria-label={t('billing.family.removeName', { name: m.name })}
                onClick={(): void => remove.mutate(m.id)}
              >
                {t('billing.family.remove')}
              </Button>
            </Group>
          ))}
          {data.invites.map((i) => (
            <Group key={i.id} justify="space-between">
              <Text size="sm" c="dimmed">
                {t('billing.family.pending')}: {isolate(i.email)}
              </Text>
              <Button
                size="xs"
                variant="subtle"
                aria-label={t('billing.family.withdrawName', { email: i.email })}
                onClick={(): void => revoke.mutate(i.id)}
              >
                {t('billing.family.withdraw')}
              </Button>
            </Group>
          ))}
          {data.members.length + data.invites.length < data.seats - 1 && (
            <form onSubmit={send}>
              <Group align="flex-end">
                <TextInput name="email" type="email" required label={t('billing.family.invite')} />
                <Button type="submit" loading={invite.isPending}>
                  {t('billing.family.send')}
                </Button>
              </Group>
            </form>
          )}
        </>
      )}
    </Stack>
  );
}

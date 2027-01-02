import { Alert, Button, Container, Group, Stack, Text, Title } from '@mantine/core';
import { useSuspenseQuery } from '@tanstack/react-query';
import { Link, useSearch } from '@tanstack/react-router';
import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { useFamilyActions } from '@/hooks/billing';
import { sessionQuery } from '@/hooks/session';

/** Where a family invite's link lands: signed in as the invited address, take the seat. */
export function JoinFamilyPage(): JSX.Element {
  const { t } = useTranslation();
  const { token } = useSearch({ from: '/family/join' });
  const { join } = useFamilyActions();
  const signedIn = Boolean(useSuspenseQuery(sessionQuery).data);
  // A 404 means the link is used up, expired or for another address.
  const badLink = !token || (join.error && 'status' in join.error && join.error.status === 404);
  return (
    <Container size="sm" py="xl">
      <Stack align="flex-start">
        <Title order={1}>{t('billing.family.joinTitle')}</Title>
        <Text>{t('billing.family.joinBody')}</Text>
        {(badLink || join.error) && (
          <Alert color="red" role="alert">
            {badLink ? t('billing.family.badLink') : t('billing.failed', { message: join.error?.message })}
          </Alert>
        )}
        {!signedIn ? (
          <>
            {/* The link isn't carried through signing in, so they open it again. */}
            <Text>{t('billing.family.signInFirst')}</Text>
            <Group>
              <Button renderRoot={(props: Record<string, unknown>): JSX.Element => <Link {...props} to="/sign-in" />}>
                {t('auth.signIn')}
              </Button>
              <Button
                variant="default"
                renderRoot={(props: Record<string, unknown>): JSX.Element => <Link {...props} to="/sign-up" />}
              >
                {t('auth.signUp')}
              </Button>
            </Group>
          </>
        ) : join.isSuccess ? (
          <Group>
            <Text role="status">{t('billing.family.joined')}</Text>
            <Button renderRoot={(props: Record<string, unknown>): JSX.Element => <Link {...props} to="/" />}>
              {t('common.done')}
            </Button>
          </Group>
        ) : (
          <Button disabled={!token} loading={join.isPending} onClick={(): void => join.mutate(token ?? '')}>
            {t('billing.family.join')}
          </Button>
        )}
      </Stack>
    </Container>
  );
}

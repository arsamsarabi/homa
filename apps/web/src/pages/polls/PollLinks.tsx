import { Button, Group, Stack, Switch, Text, TextInput, Tooltip } from '@mantine/core';
import type { ChangeEvent, JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { useGuestLink, useShareLink } from '@/hooks/polls';
import { useAnnouncer } from '@/stores';

/** Puts `url` on the clipboard and says so, or says what went wrong. */
function useCopy(): { copy: (url: string) => void; fail: (err: Error) => void } {
  const { t } = useTranslation();
  const announce = useAnnouncer((s) => s.announce);
  const fail = (err: Error): void => announce(t('polls.actionFailed', { message: err.message }), { kind: 'error' });
  const copy = (url: string): void => {
    navigator.clipboard.writeText(url).then((): void => announce(t('polls.linkCopied')), fail);
  };
  return { copy, fail };
}

/** **Copy link** and **New link** for a saved guest's personal link. */
export function GuestLinkButtons({ pollId, participantId }: { pollId: string; participantId: string }): JSX.Element {
  const { t } = useTranslation();
  const link = useGuestLink(pollId);
  const { copy, fail } = useCopy();
  const get = (renew: boolean) => (): void => link.mutate({ participantId, renew }, { onSuccess: copy, onError: fail });
  return (
    <>
      <Button size="compact-sm" variant="default" loading={link.isPending} onClick={get(false)}>
        {t('polls.copyLink')}
      </Button>
      <Tooltip label={t('polls.newLinkHint')}>
        <Button size="compact-sm" variant="subtle" disabled={link.isPending} onClick={get(true)}>
          {t('polls.newLink')}
        </Button>
      </Tooltip>
    </>
  );
}

/** The open poll's share link: on or off, and while on, the link to copy or replace. */
export function ShareLinkSection({ pollId }: { pollId: string }): JSX.Element {
  const { t } = useTranslation();
  const { query, renew, turnOff } = useShareLink(pollId, true);
  const { copy, fail } = useCopy();
  const url = query.data ?? null;
  const busy = query.isPending || renew.isPending || turnOff.isPending;
  return (
    <Stack gap="xs">
      <Switch
        label={t('polls.shareLink')}
        description={t('polls.shareHint')}
        checked={url !== null}
        disabled={busy}
        onChange={(e: ChangeEvent<HTMLInputElement>): void => {
          if (e.currentTarget.checked) renew.mutate(undefined, { onError: fail });
          else turnOff.mutate(undefined, { onError: fail });
        }}
      />
      {query.error && (
        <Text size="sm" c="red" role="alert">
          {t('polls.actionFailed', { message: query.error.message })}
        </Text>
      )}
      {url && (
        <Group align="flex-end" wrap="nowrap">
          <TextInput aria-label={t('polls.shareLink')} value={url} readOnly style={{ flex: 1 }} />
          <Button variant="default" onClick={(): void => copy(url)}>
            {t('polls.copy')}
          </Button>
          <Tooltip label={t('polls.newLinkHint')}>
            <Button
              variant="subtle"
              loading={renew.isPending}
              onClick={(): void => renew.mutate(undefined, { onError: fail })}
            >
              {t('polls.newLink')}
            </Button>
          </Tooltip>
        </Group>
      )}
    </Stack>
  );
}

import { Button, Group, Stack, Switch, Text, TextInput } from '@mantine/core';
import { type ChangeEvent, type JSX, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useGuestLink, useShareLink } from '@/hooks/polls';
import { useAnnouncer } from '@/stores';

type Copy = {
  copy: (url: string) => void;
  fail: (err: Error) => void;
  /** A link the clipboard wouldn't take, shown for copying by hand. */
  uncopied: string | null;
};

/** Puts a link on the clipboard and says so; when it can't, keeps the link to show, so it's never lost. */
function useCopy(): Copy {
  const { t } = useTranslation();
  const announce = useAnnouncer((s) => s.announce);
  const [uncopied, setUncopied] = useState<string | null>(null);
  const fail = (err: Error): void => announce(t('polls.actionFailed', { message: err.message }), { kind: 'error' });
  const copy = (url: string): void => {
    const cannot = (): void => {
      setUncopied(url);
      announce(t('polls.copyFailed'), { kind: 'error' });
    };
    setUncopied(null);
    if (navigator.clipboard?.writeText)
      navigator.clipboard.writeText(url).then((): void => announce(t('polls.linkCopied')), cannot);
    else cannot();
  };
  return { copy, fail, uncopied };
}

/** A link the clipboard wouldn't take, selected so it can be copied by hand. */
function UncopiedLink({ url }: { url: string }): JSX.Element {
  const { t } = useTranslation();
  const ref = useRef<HTMLInputElement>(null);
  useEffect((): void => {
    ref.current?.select();
  }, [url]);
  return <TextInput ref={ref} label={t('polls.copyByHand')} value={url} readOnly size="xs" />;
}

export type GuestLinksProps = { pollId: string; participantId: string; name: string };

/** **Copy link** and **New link** for a saved guest's personal link. */
export function GuestLinks({ pollId, participantId, name }: GuestLinksProps): JSX.Element {
  const { t } = useTranslation();
  const hint = useId();
  const link = useGuestLink(pollId);
  const { copy, fail, uncopied } = useCopy();
  const get = (renew: boolean) => (): void => link.mutate({ participantId, renew }, { onSuccess: copy, onError: fail });
  return (
    <Stack gap={4}>
      <Group gap="xs">
        <Button
          size="compact-sm"
          variant="default"
          loading={link.isPending}
          aria-label={t('polls.copyLinkFor', { name })}
          onClick={get(false)}
        >
          {t('polls.copyLink')}
        </Button>
        <Button
          size="compact-sm"
          variant="subtle"
          disabled={link.isPending}
          aria-label={t('polls.newLinkFor', { name })}
          aria-describedby={hint}
          onClick={get(true)}
        >
          {t('polls.newLink')}
        </Button>
        <Text id={hint} size="xs" c="dimmed">
          {t('polls.newLinkHint')}
        </Text>
      </Group>
      {uncopied && <UncopiedLink url={uncopied} />}
    </Stack>
  );
}

/** The open poll's share link: on or off, and while on, the link to copy or replace. */
export function ShareLinkSection({ pollId }: { pollId: string }): JSX.Element {
  const { t } = useTranslation();
  const hint = useId();
  const { query, renew, turnOff } = useShareLink(pollId);
  const { copy, fail, uncopied } = useCopy();
  const url = query.data ?? null;
  const busy = query.isPending || query.isError || renew.isPending || turnOff.isPending;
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
        <>
          <Group align="flex-end" wrap="nowrap">
            <TextInput label={t('polls.shareLinkAddress')} value={url} readOnly style={{ flex: 1 }} />
            <Button variant="default" onClick={(): void => copy(url)}>
              {t('polls.copy')}
            </Button>
            <Button
              variant="subtle"
              loading={renew.isPending}
              aria-describedby={hint}
              onClick={(): void => renew.mutate(undefined, { onError: fail })}
            >
              {t('polls.newLink')}
            </Button>
          </Group>
          <Text id={hint} size="xs" c="dimmed">
            {t('polls.newLinkHint')}
          </Text>
        </>
      )}
      {uncopied && uncopied !== url && <UncopiedLink url={uncopied} />}
    </Stack>
  );
}

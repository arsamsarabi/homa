import { Alert, Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { type FocusEvent, type JSX, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useFollowMutations } from '@/hooks/people';

export type FeedLinkModalProps = {
  person: { id: string; name: string };
  /** A link was made earlier; the server never shows it again. */
  hasFeed: boolean;
  onClose: () => void;
};

/** The private ICS link for a person you follow: get it, copy it, replace it or turn it off. */
export function FeedLinkModal({ person, hasFeed, onClose }: FeedLinkModalProps): JSX.Element {
  const { t } = useTranslation();
  const { makeFeed, dropFeed } = useFollowMutations();
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [copyNote, setCopyNote] = useState<'copied' | 'byHand' | null>(null);
  const error = makeFeed.error ?? dropFeed.error;

  const make = (): void =>
    makeFeed.mutate(person.id, {
      onSuccess: (made: string): void => {
        setUrl(made);
        setConfirming(false);
        setCopyNote(null);
      },
    });
  const turnOff = (): void =>
    dropFeed.mutate(person.id, {
      onSuccess: (): void => {
        setUrl(null);
        setConfirming(false);
      },
    });
  // The clipboard is missing on plain http; the link stays on screen, selected to copy by hand.
  const copy = async (link: string): Promise<void> => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(link);
      setCopyNote('copied');
    } catch {
      input.current?.select();
      setCopyNote('byHand');
    }
  };

  return (
    <Modal opened onClose={onClose} title={t('follow.feed.title', { name: person.name })}>
      <Stack>
        <Text size="sm">{t('follow.feed.hint', { name: person.name })}</Text>
        {url ? (
          <Stack gap={4}>
            <Group align="flex-end" wrap="nowrap">
              <TextInput
                ref={input}
                label={t('follow.feed.label')}
                value={url}
                readOnly
                style={{ flex: 1 }}
                onFocus={(e: FocusEvent<HTMLInputElement>): void => e.currentTarget.select()}
              />
              <Button variant="default" onClick={(): void => void copy(url)}>
                {t('follow.feed.copy')}
              </Button>
            </Group>
            <Text size="xs" c="dimmed" role="status">
              {copyNote && t(copyNote === 'copied' ? 'follow.feed.copied' : 'follow.feed.copyByHand')}
            </Text>
          </Stack>
        ) : (
          hasFeed && <Text size="sm">{t('follow.feed.exists')}</Text>
        )}
        {error && (
          <Alert color="red" role="alert" icon={<IconAlertTriangle size={18} aria-hidden />}>
            {t('follow.feed.failed', { message: error.message })}
          </Alert>
        )}
        {!url && !hasFeed ? (
          <Group justify="flex-end">
            <Button onClick={make} loading={makeFeed.isPending}>
              {t('follow.feed.get')}
            </Button>
          </Group>
        ) : confirming ? (
          <Stack gap="xs">
            <Text size="sm">{t('follow.feed.renewWarning')}</Text>
            <Group justify="flex-end">
              <Button variant="default" onClick={(): void => setConfirming(false)}>
                {t('common.cancel')}
              </Button>
              <Button color="red" onClick={make} loading={makeFeed.isPending}>
                {t('follow.feed.renewConfirm')}
              </Button>
            </Group>
          </Stack>
        ) : (
          <Group justify="flex-end">
            <Button variant="subtle" color="red" onClick={turnOff} loading={dropFeed.isPending}>
              {t('follow.feed.turnOff')}
            </Button>
            <Button variant="default" onClick={(): void => setConfirming(true)}>
              {t('follow.feed.renew')}
            </Button>
          </Group>
        )}
      </Stack>
    </Modal>
  );
}

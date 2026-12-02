import { Button, Stack, Text } from '@mantine/core';
import { type JSX, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api';
import { useFollowMutations, useFollows } from '@/hooks/people';
import classes from './FollowButton.module.css';

export type FollowButtonProps = { person: { id: string; name: string } };

/** Follow or unfollow a person: a toggle that reads "Following" while on. */
export function FollowButton({ person }: FollowButtonProps): JSX.Element {
  const { t } = useTranslation();
  const noteId = useId();
  const follows = useFollows();
  const { follow, unfollow } = useFollowMutations();
  const following = Boolean(follows.data?.some((f) => f.person.id === person.id));
  // Following someone who shares nothing is a 404, so nobody can probe what others share.
  const error = follow.error ?? unfollow.error;
  const note =
    error instanceof ApiError && error.status === 404
      ? t('follow.notShared', { name: person.name })
      : error && t('follow.failed', { message: error.message });
  return (
    <Stack gap={2} align="flex-end">
      <Button
        size="xs"
        variant={following ? 'light' : 'default'}
        className={classes.button}
        aria-label={t('follow.followLabel', { name: person.name })}
        aria-pressed={following}
        aria-describedby={note ? noteId : undefined}
        disabled={follows.isPending}
        loading={follow.isPending || unfollow.isPending}
        onClick={(): void => {
          follow.reset();
          unfollow.reset();
          (following ? unfollow : follow).mutate(person.id);
        }}
      >
        {t(following ? 'follow.following' : 'follow.follow')}
      </Button>
      {note && (
        <Text id={noteId} size="xs" c="dimmed" role="status">
          {note}
        </Text>
      )}
    </Stack>
  );
}

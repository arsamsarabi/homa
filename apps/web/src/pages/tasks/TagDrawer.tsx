import { Button, Stack, Text, TextInput } from '@mantine/core';
import { IconTag } from '@tabler/icons-react';
import { useNavigate } from '@tanstack/react-router';
import { type FormEvent, type JSX, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FormDrawer, FormFooter } from '@/components';
import { useConfirmClose } from '@/hooks/confirm-close';
import { useTagMutations } from '@/hooks/tasks';
import type { Tag } from '@/schemas';
import { useAnnouncer } from '@/stores';
import { useTasksPageModel } from './model';

function TagForm({
  tag,
  onClose,
  onSaved,
  onDirty,
}: {
  tag: Tag;
  onClose: () => void;
  onSaved: () => void;
  onDirty: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const m = useTasksPageModel();
  const navigate = useNavigate();
  const { rename, remove } = useTagMutations();
  const announce = useAnnouncer((s) => s.announce);
  const [error, setError] = useState<string>();
  const fail = (err: Error): void => setError(err.message);

  const submit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get('name') ?? '').trim();
    rename.mutate(
      { id: tag.id, name },
      {
        onSuccess: () => {
          announce(t('tasks.tagSaved'));
          onSaved();
          // The tag list's URL is its name.
          void navigate({ to: '/tasks', search: { tag: name } });
        },
        onError: fail,
      },
    );
  };

  const onDelete = (): void =>
    remove.mutate(tag.id, {
      onSuccess: () => {
        announce(t('tasks.tagDeleted', { name: tag.name }));
        onSaved();
        m.leaveList();
      },
      onError: fail,
    });

  return (
    <form onSubmit={submit} onInput={onDirty} onChange={onDirty}>
      <Stack>
        <TextInput
          name="name"
          label={t('tasks.tagName')}
          defaultValue={tag.name}
          maxLength={50}
          required
          data-autofocus
        />
        <Text size="xs" c="dimmed">
          {t('tasks.tagDeleteHint')}
        </Text>
        <FormFooter
          submitLabel={t('tasks.tagSave')}
          submitting={rename.isPending}
          onCancel={onClose}
          error={error && t('tasks.tagFailed', { message: error })}
          start={
            <Button variant="subtle" color="red" onClick={onDelete} loading={remove.isPending}>
              {t('tasks.tagDelete')}
            </Button>
          }
        />
      </Stack>
    </form>
  );
}

/** Rename or delete a tag. */
export function TagDrawer(): JSX.Element {
  const { t } = useTranslation();
  const m = useTasksPageModel();
  const guard = useConfirmClose(() => m.setTagEditing(undefined));
  useEffect(() => {
    guard.resetDirty();
  }, [m.tagEditing?.id]);
  return (
    <FormDrawer
      opened={m.tagEditing !== undefined}
      onClose={guard.requestClose}
      guard={guard}
      title={t('tasks.editTag')}
      icon={<IconTag size={20} />}
    >
      {m.tagEditing && (
        <TagForm
          key={m.tagEditing.id}
          tag={m.tagEditing}
          onClose={guard.requestClose}
          onSaved={guard.forceClose}
          onDirty={guard.markDirty}
        />
      )}
    </FormDrawer>
  );
}

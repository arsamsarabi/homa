import { Button, Group, Stack, Text, Textarea } from '@mantine/core';
import { type ChangeEvent, type JSX, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

export type CompletionNoteProps = {
  note: string | null;
  /** Show the field so they can add a note now, after marking done. */
  asking?: boolean;
  /** Viewers who can see the note but cannot change it. */
  readOnly?: boolean;
  onSave: (note: string | null) => void;
  saving?: boolean;
};

const LIMIT = 500;

/** Optional short note after a session or task is done. Completing never waits on this field. */
export function CompletionNote({
  note,
  asking = false,
  readOnly = false,
  onSave,
  saving = false,
}: CompletionNoteProps): JSX.Element | null {
  const { t } = useTranslation();
  const id = useId();
  const [editing, setEditing] = useState(asking && !note);
  const [draft, setDraft] = useState(note ?? '');

  if (readOnly) {
    if (!note) return null;
    return (
      <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
        {note}
      </Text>
    );
  }

  if (!asking && !note && !editing) {
    return (
      <Button size="compact-xs" variant="subtle" onClick={(): void => setEditing(true)}>
        {t('completion.add')}
      </Button>
    );
  }

  if (!editing && note) {
    return (
      <Stack gap={4}>
        <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
          {note}
        </Text>
        <Group gap="xs">
          <Button
            size="compact-xs"
            variant="subtle"
            onClick={(): void => {
              setDraft(note);
              setEditing(true);
            }}
          >
            {t('completion.edit')}
          </Button>
          <Button size="compact-xs" variant="subtle" color="gray" onClick={(): void => onSave(null)}>
            {t('completion.clear')}
          </Button>
        </Group>
      </Stack>
    );
  }

  const save = (): void => {
    const next = draft.trim() || null;
    onSave(next);
    setEditing(false);
  };

  return (
    <Stack gap={6}>
      <Textarea
        id={id}
        label={t('completion.howDidItGo')}
        value={draft}
        onChange={(e: ChangeEvent<HTMLTextAreaElement>): void => setDraft(e.currentTarget.value)}
        maxLength={LIMIT}
        autosize
        minRows={1}
        maxRows={4}
      />
      <Group gap="xs">
        <Button type="button" size="compact-xs" loading={saving} onClick={save}>
          {t('completion.save')}
        </Button>
        {note && (
          <Button
            type="button"
            size="compact-xs"
            variant="default"
            onClick={(): void => {
              setDraft(note);
              setEditing(false);
            }}
          >
            {t('common.cancel')}
          </Button>
        )}
      </Group>
    </Stack>
  );
}

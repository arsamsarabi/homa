import { Button, Checkbox, Group, NativeSelect, Stack, TagsInput, Text, Textarea, TextInput } from '@mantine/core';
import { IconChecklist } from '@tabler/icons-react';
import { type ChangeEvent, type FormEvent, type JSX, type KeyboardEvent, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CompletionNote, FormDrawer, FormFooter, ReminderChips, RepeatPicker, useSecondPicker } from '@/components';
import { useConfirmClose } from '@/hooks/confirm-close';
import { useTaskMutations } from '@/hooks/tasks';
import type { Task } from '@/schemas';
import { isSubDaily, REPEAT_UNITS, weekdayOf } from '@/services/repeat';

/** Dues are days (with an optional time), so tasks repeat by the day or longer. */
const TASK_UNITS = REPEAT_UNITS.filter((u) => !isSubDaily(u));

import { useAnnouncer } from '@/stores';
import { EstimatePicker } from './EstimatePicker';
import { useTasksPageModel } from './model';
import { TaskBlock } from './TaskBlock';

const PRIORITIES = ['0', '1', '2', '3'] as const;

function TaskForm({
  task,
  onClose,
  onSaved,
  onDirty,
}: {
  task: Task;
  onClose: () => void;
  onSaved: () => void;
  onDirty: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const secondPicker = useSecondPicker();
  const m = useTasksPageModel();
  const { update, remove, create, complete, reopen } = useTaskMutations();
  const announce = useAnnouncer((s) => s.announce);
  const [error, setError] = useState<string>();
  const [dueDate, setDueDate] = useState(task.dueDate ?? '');
  const [tags, setTags] = useState<string[]>(task.tags);
  const [reminders, setReminders] = useState<number[]>(task.reminders);
  const [subtask, setSubtask] = useState('');
  const subtasks = task.parentId ? [] : m.subtasksOf(task.id);
  const [estimate, setEstimate] = useState<number | null>(task.estimateMinutes);
  const [askSubtask, setAskSubtask] = useState<Task>();
  const [rrule, setRrule] = useState<string | null>(task.rrule);
  // Inline Alert owns failure feedback; do not also toast.
  const fail = (err: Error): void => setError(err.message);
  const formId = useId();

  const submit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const time = String(f.get('dueTime') ?? '');
    update.mutate(
      {
        id: task.id,
        title: String(f.get('title') ?? '').trim(),
        notes: String(f.get('notes') ?? '').trim() || null,
        ...(task.parentId ? {} : { projectId: String(f.get('projectId') ?? '') || null }),
        priority: Number(f.get('priority') ?? 0),
        tags,
        dueDate: dueDate || null,
        dueTime: dueDate && time ? time : null,
        estimateMinutes: estimate,
        rrule: dueDate ? rrule : null,
        reminders: dueDate ? reminders : [],
      },
      {
        onSuccess: () => {
          announce(t('tasks.saved'));
          onSaved();
        },
        onError: fail,
      },
    );
  };

  const onDelete = (): void => {
    const title = task.title;
    onSaved();
    remove.mutate(task.id, {
      onSuccess: () => announce(t('tasks.deleted', { title })),
      onError: (err: Error): void => announce(t('tasks.deleteFailed', { message: err.message }), { kind: 'error' }),
    });
  };

  const addSubtask = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const title = subtask.trim();
    if (!title) return;
    create.mutate({ title, tz: task.tz, parentId: task.id }, { onSuccess: () => setSubtask(''), onError: fail });
  };

  return (
    <Stack>
      <form id={formId} onSubmit={submit} onInput={onDirty} onChange={onDirty}>
        <Stack>
          <TextInput
            name="title"
            label={t('tasks.title')}
            defaultValue={task.title}
            maxLength={500}
            required
            data-autofocus
          />
          <Textarea
            name="notes"
            label={t('tasks.notes')}
            defaultValue={task.notes ?? ''}
            autosize
            minRows={2}
            maxLength={10_000}
          />
          {!task.parentId && (
            <NativeSelect
              name="projectId"
              label={t('tasks.project')}
              defaultValue={task.projectId ?? ''}
              data={[
                { value: '', label: t('tasks.inbox') },
                ...m.projects.map((p) => ({ value: p.id, label: p.name })),
              ]}
            />
          )}
          <Group grow align="flex-start">
            <TextInput
              name="dueDate"
              type="date"
              {...secondPicker()}
              label={t('tasks.due')}
              value={dueDate}
              onChange={(e: ChangeEvent<HTMLInputElement>): void => {
                onDirty();
                setDueDate(e.currentTarget.value);
              }}
              description={dueDate ? m.labels.due({ dueDate, dueTime: null, tz: task.tz }) : t('tasks.clearDue')}
            />
            <TextInput
              name="dueTime"
              type="time"
              label={t('tasks.dueTime')}
              defaultValue={task.dueTime ?? ''}
              disabled={!dueDate}
              description={t('tasks.dueTimeHint', { tz: task.tz })}
            />
          </Group>
          <RepeatPicker
            value={rrule}
            onChange={(v: string | null): void => {
              onDirty();
              setRrule(v);
            }}
            startDay={dueDate ? weekdayOf(new Date(`${dueDate}T00:00:00Z`)) : undefined}
            units={TASK_UNITS}
            disabled={!dueDate}
            description={dueDate ? undefined : t('tasks.repeatNeedsDate')}
          />
          <ReminderChips
            value={reminders}
            onChange={(v: number[]): void => {
              onDirty();
              setReminders(v);
            }}
            atStartLabel={t('tasks.atDue')}
            disabled={!dueDate}
            description={dueDate ? t('tasks.reminderHint') : t('tasks.reminderNeedsDate')}
          />
          <EstimatePicker
            value={estimate}
            onChange={(v: number | null): void => {
              onDirty();
              setEstimate(v);
            }}
          />
          <NativeSelect
            name="priority"
            label={t('tasks.priority')}
            defaultValue={String(task.priority)}
            data={PRIORITIES.map((p) => ({ value: p, label: t(`tasks.priorities.${p}`) }))}
          />
          <TagsInput
            label={t('tasks.tagsField')}
            description={t('tasks.tagsHint')}
            value={tags}
            onChange={(v: string[]): void => {
              onDirty();
              setTags(v);
            }}
            data={m.tags.map((g) => g.name)}
            maxTags={20}
            splitChars={[',']}
            clearable
          />
          {!task.parentId && (
            <Stack gap={4}>
              <Text size="sm" fw={500}>
                {t('tasks.subtasks')}
              </Text>
              {subtasks.map((s) => (
                <Checkbox
                  key={s.id}
                  size="sm"
                  radius="xl"
                  label={s.title}
                  checked={s.completedAt !== null}
                  onChange={(): void =>
                    (s.completedAt ? reopen : complete).mutate(s.id, {
                      onSuccess: (after: Task): void => {
                        if (after.completedAt) setAskSubtask(after);
                      },
                      onError: fail,
                    })
                  }
                />
              ))}
              <TextInput
                size="sm"
                aria-label={t('tasks.addSubtask')}
                placeholder={t('tasks.addSubtask')}
                value={subtask}
                onChange={(e: ChangeEvent<HTMLInputElement>): void => setSubtask(e.currentTarget.value)}
                onKeyDown={addSubtask}
                maxLength={500}
              />
            </Stack>
          )}
        </Stack>
      </form>
      {/* Outside the form so Block time fields do not mark the task draft dirty. */}
      {(task.completedAt || task.completionNote) && (
        <CompletionNote
          note={task.completionNote}
          asking={Boolean(task.completedAt)}
          saving={update.isPending}
          onSave={(note: string | null): void =>
            update.mutate(
              { id: task.id, completionNote: note },
              {
                onSuccess: () => announce(t(note ? 'completion.saved' : 'completion.cleared')),
                onError: fail,
              },
            )
          }
        />
      )}
      {askSubtask && (
        <CompletionNote
          note={null}
          asking
          saving={update.isPending}
          onSave={(note: string | null): void =>
            update.mutate(
              { id: askSubtask.id, completionNote: note },
              {
                onSuccess: (): void => {
                  announce(t(note ? 'completion.saved' : 'completion.cleared'));
                  setAskSubtask(undefined);
                },
                onError: fail,
              },
            )
          }
        />
      )}
      <TaskBlock task={task} />
      {subtasks.length > 0 && (
        <Text size="xs" c="dimmed">
          {t('tasks.deleteHint')}
        </Text>
      )}
      <FormFooter
        form={formId}
        submitLabel={t('tasks.save')}
        submitting={update.isPending}
        onCancel={onClose}
        error={error && t('tasks.saveFailed', { message: error })}
        start={
          <Button variant="subtle" color="red" onClick={onDelete} loading={remove.isPending}>
            {t('tasks.delete')}
          </Button>
        }
      />
    </Stack>
  );
}

/** Edit a task: title, notes, project, due, repeat, priority, tags and subtasks; or delete it. */
export function TaskDrawer(): JSX.Element {
  const { t } = useTranslation();
  const m = useTasksPageModel();
  const realClose = (): void => m.openTask(undefined);
  const guard = useConfirmClose(realClose);
  const editingId = m.editing?.id;
  useEffect(() => {
    guard.resetDirty();
  }, [editingId]);

  return (
    <FormDrawer
      opened={m.editing !== undefined}
      onClose={realClose}
      guard={guard}
      title={t('tasks.editTitle')}
      icon={<IconChecklist size={20} />}
    >
      {m.editing && (
        <TaskForm
          key={m.editing.id}
          task={m.editing}
          onClose={guard.requestClose}
          onSaved={guard.forceClose}
          onDirty={guard.markDirty}
        />
      )}
    </FormDrawer>
  );
}

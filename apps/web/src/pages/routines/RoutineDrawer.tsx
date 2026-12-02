import {
  Alert,
  Button,
  ColorInput,
  Drawer,
  Group,
  MultiSelect,
  NativeSelect,
  NumberInput,
  Select,
  Stack,
  Switch,
  Textarea,
  TextInput,
} from '@mantine/core';
import { type ChangeEvent, type FormEvent, type JSX, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmCloseModal, ReminderChips } from '@/components';
import { useCalendars } from '@/hooks/calendar';
import { useConfirmClose } from '@/hooks/confirm-close';
import { usePeople } from '@/hooks/people';
import { useRoutineMutations } from '@/hooks/routines';
import { SWATCHES } from '@/pages/settings/calendars';
import { type Routine, TIMES_OF_DAY, type TimeOfDay } from '@/schemas';
import { writableCalendarPickerGroups } from '@/services/calendar-sharing';
import { formOf, hhmmOf, type RoutineForm, routineBody, routineErrors } from '@/services/routines';
import { browserTimeZone, timeZones } from '@/services/zones';
import { defaultCalendarId, useAnnouncer, useLastCalendar } from '@/stores';
import { DayChips } from './DayChips';
import { DurationPicker } from './DurationPicker';

/** Custom window ends, every half hour: starts 00:00–23:30, ends 00:30–24:00. */
const HALF_HOURS = Array.from({ length: 49 }, (_, i) => i * 30);
const FROM_TIMES = HALF_HOURS.slice(0, -1).map((m) => ({ value: String(m), label: hhmmOf(m) }));
const TO_TIMES = HALF_HOURS.slice(1).map((m) => ({ value: String(m), label: hhmmOf(m) }));

function RoutineFormFields({
  routine,
  onClose,
  onSaved,
  onDirty,
}: {
  routine?: Routine;
  onClose: () => void;
  onSaved: (id: string) => void;
  onDirty: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const calendars = useCalendars();
  const people = usePeople();
  const lastId = useLastCalendar((s) => s.id);
  const { create, update } = useRoutineMutations();
  const announce = useAnnouncer((s) => s.announce);
  const [f, setF] = useState<RoutineForm>(() =>
    // New routines are in the browser's zone (the API would otherwise take the home zone, or fail).
    formOf(routine, { calendarId: '', tz: browserTimeZone(), color: SWATCHES[0] }),
  );
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string>();
  const set = (patch: Partial<RoutineForm>): void => {
    onDirty();
    setF((was) => ({ ...was, ...patch }));
  };
  const calendarOptions = useMemo(
    () =>
      // Sessions go in your own calendars only, never one shared with you.
      writableCalendarPickerGroups(
        (calendars.data ?? []).filter((c) => c.access === 'owner'),
        t('calendars.mine'),
        (name: string) => t('calendars.sharedBy', { name }),
      ),
    [calendars.data, t],
  );
  const zones = useMemo((): string[] => timeZones(), []);
  // Until one is picked: where events were last made, else the first writable calendar (they load late).
  const form: RoutineForm = {
    ...f,
    calendarId:
      f.calendarId ||
      defaultCalendarId(
        calendarOptions.flatMap((g) => g.items.map((i) => i.value)),
        lastId,
      ) ||
      '',
  };
  const errors = tried ? routineErrors(form) : {};
  const err = (key: keyof typeof errors): string | undefined =>
    errors[key] ? t(`routines.errors.${errors[key]}`) : undefined;

  const submit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    setTried(true);
    if (Object.keys(routineErrors(form)).length) return;
    const done = (r: Routine): void => {
      announce(t('routines.saved'));
      onSaved(r.id);
    };
    const fail = (x: Error): void => setError(x.message);
    const body = routineBody(form);
    if (routine) update.mutate({ id: routine.id, ...body }, { onSuccess: done, onError: fail });
    else create.mutate(body, { onSuccess: done, onError: fail });
  };

  return (
    <form onSubmit={submit} noValidate>
      <Stack>
        {error && (
          <Alert color="red" role="alert">
            {t('routines.saveFailed', { message: error })}
          </Alert>
        )}
        <TextInput
          label={t('routines.fields.title')}
          value={f.title}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => set({ title: e.currentTarget.value })}
          maxLength={200}
          required
          error={err('title')}
          data-autofocus
        />
        <ColorInput
          label={t('routines.fields.color')}
          value={f.color}
          onChange={(v: string): void => set({ color: v })}
          format="hex"
          withPicker={false}
          swatches={[...SWATCHES]}
          swatchesPerRow={7}
          closeOnColorSwatchClick
        />
        <DurationPicker value={f.durationMinutes} onChange={(v: number): void => set({ durationMinutes: v })} />
        <NumberInput
          label={t('routines.fields.perWeek')}
          value={f.perWeek}
          onChange={(v: number | string): void => set({ perWeek: v })}
          min={1}
          max={14}
          allowDecimal={false}
          required
          error={err('perWeek')}
        />
        <DayChips value={f.days} onChange={(v: number): void => set({ days: v })} error={err('days')} />
        <NativeSelect
          label={t('routines.fields.timeOfDay')}
          value={f.timeOfDay}
          onChange={(e: ChangeEvent<HTMLSelectElement>): void => set({ timeOfDay: e.currentTarget.value as TimeOfDay })}
          data={TIMES_OF_DAY.map((x) => ({ value: x, label: t(`routines.times.${x}`) }))}
          error={f.timeOfDay === 'custom' ? undefined : err('window')}
        />
        {f.timeOfDay === 'custom' && (
          <Group grow align="flex-start">
            <NativeSelect
              label={t('routines.fields.from')}
              value={String(f.windowFrom)}
              onChange={(e: ChangeEvent<HTMLSelectElement>): void => set({ windowFrom: Number(e.currentTarget.value) })}
              data={FROM_TIMES}
              error={err('window')}
            />
            <NativeSelect
              label={t('routines.fields.to')}
              value={String(f.windowTo)}
              onChange={(e: ChangeEvent<HTMLSelectElement>): void => set({ windowTo: Number(e.currentTarget.value) })}
              data={TO_TIMES}
            />
          </Group>
        )}
        <NativeSelect
          label={t('routines.fields.calendar')}
          description={t('routines.fields.calendarHint')}
          value={form.calendarId}
          onChange={(e: ChangeEvent<HTMLSelectElement>): void => set({ calendarId: e.currentTarget.value })}
          data={calendarOptions}
          error={err('calendarId')}
        />
        <ReminderChips
          // A routine has one reminder: adding another replaces it.
          value={f.reminderMinutes === null ? [] : [f.reminderMinutes]}
          onChange={(v: number[]): void => set({ reminderMinutes: v.at(-1) ?? null })}
        />
        <Switch
          label={t('routines.fields.nudge')}
          description={t('routines.fields.nudgeHint')}
          checked={f.nudge}
          onChange={(e: ChangeEvent<HTMLInputElement>): void => set({ nudge: e.currentTarget.checked })}
        />
        <MultiSelect
          label={t('routines.fields.people')}
          description={t('routines.fields.peopleHint')}
          data={(people.data ?? []).map((p) => ({ value: p.id, label: `${p.name} (${p.email})` }))}
          value={f.participants}
          onChange={(v: string[]): void => set({ participants: v })}
          searchable
          clearable
          hidePickedOptions
          nothingFoundMessage={t('people.circles.nobodyFound')}
          comboboxProps={{ withinPortal: false }}
        />
        <Select
          label={t('routines.fields.tz')}
          description={t('routines.fields.tzHint')}
          data={zones.includes(f.tz) ? zones : [f.tz, ...zones]}
          value={f.tz}
          onChange={(v: string | null): void => {
            if (v) set({ tz: v });
          }}
          searchable
          allowDeselect={false}
          comboboxProps={{ withinPortal: false }}
        />
        <Textarea
          label={t('routines.fields.notes')}
          value={f.notes}
          onChange={(e: ChangeEvent<HTMLTextAreaElement>): void => set({ notes: e.currentTarget.value })}
          autosize
          minRows={2}
          maxLength={5000}
        />
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={create.isPending || update.isPending}>
            {t('routines.save')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export type RoutineDrawerProps = {
  opened: boolean;
  /** The routine to edit; a new one when omitted. */
  routine?: Routine;
  onClose: () => void;
  onSaved: (id: string) => void;
};

/** Create or edit a routine: what, how long, how often, when, where, and who (as a note). */
export function RoutineDrawer({ opened, routine, onClose, onSaved }: RoutineDrawerProps): JSX.Element {
  const { t } = useTranslation();
  const guard = useConfirmClose(onClose);
  useEffect(() => {
    if (opened) guard.resetDirty();
  }, [opened]);
  return (
    <>
      <Drawer
        opened={opened}
        onClose={guard.requestClose}
        position="right"
        size="md"
        padding="lg"
        title={routine ? t('routines.editTitle') : t('routines.newTitle')}
      >
        {opened && (
          <RoutineFormFields
            key={routine?.id ?? 'new'}
            routine={routine}
            onClose={guard.requestClose}
            onSaved={(id: string): void => {
              guard.forceClose();
              onSaved(id);
            }}
            onDirty={guard.markDirty}
          />
        )}
      </Drawer>
      <ConfirmCloseModal opened={guard.asking} onDiscard={guard.discard} onKeep={guard.keepEditing} />
    </>
  );
}

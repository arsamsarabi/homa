import {
  ActionIcon,
  Button,
  Checkbox,
  Group,
  NumberInput,
  SegmentedControl,
  Select,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { IconCalendarQuestion, IconClock, IconX } from '@tabler/icons-react';
import type { TFunction } from 'i18next';
import { type ChangeEvent, type FormEvent, type JSX, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AmountPicker,
  FormDrawer,
  FormFooter,
  LocationText,
  PlanLock,
  placeFromForm,
  useSecondPicker,
} from '@/components';
import { useAllowed } from '@/hooks/billing';
import { useCalendars } from '@/hooks/calendar';
import { useConfirmClose } from '@/hooks/confirm-close';
import { type PollFields, usePollMutations } from '@/hooks/polls';
import { useHomeZone } from '@/hooks/settings';
import { POLL_MODES, type Poll, type PollMode } from '@/schemas';
import { isWritableCalendar } from '@/services/calendar-sharing';
import { addDays, isoDate, isoLocal, parseIsoLocal, today } from '@/services/dates';
import { travelDuration } from '@/services/event-form';
import { slotLabel } from '@/services/polls';
import { instantOf, wallOf } from '@/services/zones';
import { useAnnouncer } from '@/stores';
import { ALL_DAYS, ModeFields, type ModeFieldsProps, type ModeValue, TRIP_DAYS, WINDOW_DAYS } from './ModeFields';
import { ShareLinkSection } from './PollLinks';
import { type Chosen, chosenFrom, PollPeople, toPerson } from './PollPeople';
import { SlotGrid } from './SlotGrid';
import { SuggestTimes } from './SuggestTimes';

const LENGTHS = [30, 60, 90, 120, 180] as const;
const MAX_MINUTES = 24 * 60;
const DAY_MS = 86_400_000;

const hhmm = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const minutes = (s: string): number => {
  const [h, m] = s.split(':').map(Number);
  return Math.round(((h ?? 0) * 60 + (m ?? 0)) / 30) * 30;
};

/** The trip and window fields as the form holds them: the poll's own, or a month starting next week. */
function modeValue(poll: Poll | undefined, zone: string): ModeValue {
  const start = addDays(today(zone), 7);
  return {
    from: poll?.window?.from ?? isoDate(start),
    to: poll?.window?.to ?? isoDate(addDays(start, 30)),
    minNights: poll?.trip?.minNights ?? 2,
    maxNights: poll?.trip?.maxNights ?? 4,
    startDays: poll?.trip?.startDays ?? ALL_DAYS,
    weekend: poll?.trip?.weekend ?? false,
    dayFrom: hhmm(poll?.day?.from ?? 7 * 60),
    dayTo: hhmm(poll?.day?.to ?? 23 * 60),
  };
}

export type PollEditorProps = {
  opened: boolean;
  /** The poll to change; a new one when left out. */
  poll?: Poll;
  onClose: () => void;
  onSaved: (id: string) => void;
};

type ModeProblems = ModeFieldsProps['errors'];

/** What is wrong with the days, nights or hours, by field; empty when the server will take them. */
function modeProblems(t: TFunction, mode: PollMode, v: ModeValue, length: number): ModeProblems {
  const text = (k: string): string => t(`polls.mode.${k}`);
  const out: ModeProblems = {};
  const span = (Date.parse(v.to) - Date.parse(v.from)) / DAY_MS + 1;
  if (Number.isNaN(span)) out.window = text('chooseDays');
  else if (span < 1) out.window = text('backwards');
  else if (span > (mode === 'trip' ? TRIP_DAYS : WINDOW_DAYS)) out.window = text(`tooLong_${mode}`);
  if (mode === 'trip') {
    if (Number(v.maxNights) < Number(v.minNights)) out.nights = text('nightsOrder');
    else if (v.startDays === 0) out.startDays = text('noStartDay');
  } else if (minutes(v.dayTo) - minutes(v.dayFrom) < length) out.hours = text('hoursShort');
  return out;
}

/** Create or change a poll: what it is, who's in it, the times to choose from, and the deadline. */
export function PollEditor({ opened, poll, onClose, onSaved }: PollEditorProps): JSX.Element {
  const { t, i18n } = useTranslation();
  const secondPicker = useSecondPicker();
  const tz = useHomeZone();
  const calendars = useCalendars();
  const { create, update, open } = usePollMutations();
  const announce = useAnnouncer((s) => s.announce);
  const [error, setError] = useState<string>();
  const [duration, setDuration] = useState(60);
  const [chosen, setChosen] = useState<Chosen[]>([]);
  // Saved guests taken off in this edit. The server keeps any guest not listed (one may join meanwhile).
  const [removed, setRemoved] = useState<string[]>([]);
  const [slots, setSlots] = useState<string[]>([]);
  const [adding, setAdding] = useState('');
  const [holds, setHolds] = useState(false);
  const [calendarId, setCalendarId] = useState<string | null>(null);
  const [quorum, setQuorum] = useState<number | string>('');
  const [mode, setMode] = useState<PollMode>('slots');
  const modesAllowed = useAllowed('pollModes');
  const assistAllowed = useAllowed('pollAssist');
  const [mv, setMv] = useState<ModeValue>(() => modeValue(undefined, tz));
  const [modeErrors, setModeErrors] = useState<ModeProblems>({});
  const guard = useConfirmClose(() => {
    setError(undefined);
    onClose();
  });
  const zone = poll?.tz ?? tz;
  const draft = !poll || poll.status === 'draft';
  const sent = Boolean(poll) && !draft;
  const painted = mode !== 'slots';
  const busy = create.isPending || update.isPending || open.isPending;

  useEffect(() => {
    if (!opened) return;
    guard.resetDirty();
    setDuration(poll?.durationMinutes ?? 60);
    setChosen(chosenFrom(poll));
    setRemoved([]);
    setSlots(poll?.slots.map((s) => s.start) ?? []);
    setHolds(poll?.holds ?? false);
    setCalendarId(poll?.calendarId ?? null);
    setQuorum(poll?.quorum ?? '');
    setAdding('');
    setMode(poll?.mode ?? 'slots');
    setMv(modeValue(poll, poll?.tz ?? tz));
    setModeErrors({});
  }, [opened, poll?.id]);

  const dirty = (): void => guard.markDirty();
  const members = chosen.flatMap((x) => (x.kind === 'member' ? [{ userId: x.userId, required: x.required }] : []));
  const addSlot = (iso: string): void => {
    dirty();
    setSlots((was) => (was.includes(iso) ? was : [...was, iso].sort()));
  };
  const writable = (calendars.data ?? []).filter(isWritableCalendar);

  const save =
    (send: boolean) =>
    (e?: FormEvent<HTMLFormElement>): void => {
      e?.preventDefault();
      const form = document.getElementById('poll-editor') as HTMLFormElement | null;
      if (!form?.reportValidity()) return;
      const f = new FormData(form);
      const deadlineWall = parseIsoLocal(String(f.get('deadline') ?? ''));
      const text = (k: string): string | null => String(f.get(k) ?? '').trim() || null;
      const length = mode === 'trip' ? MAX_MINUTES : duration;
      const errors = painted ? modeProblems(t, mode, mv, length) : {};
      setModeErrors(errors);
      if (!sent && Object.keys(errors).length > 0) return;
      const fields: PollFields = {
        title: String(f.get('title') ?? '').trim(),
        description: text('description'),
        location: text('location'),
        locationLat: placeFromForm(f).lat,
        locationLng: placeFromForm(f).lng,
        durationMinutes: length,
        tz: zone,
        slots: painted ? [] : slots,
        people: chosen.map(toPerson),
        deadline: deadlineWall ? instantOf(deadlineWall, zone).toISOString() : null,
        quorum: typeof quorum === 'number' ? quorum : null,
        holds: painted ? false : holds,
        calendarId: calendarId ?? writable[0]?.id ?? null,
        mode,
        window: painted ? { from: mv.from, to: mv.to } : null,
        trip:
          mode === 'trip'
            ? {
                minNights: Number(mv.minNights),
                maxNights: Number(mv.maxNights),
                startDays: mv.startDays === ALL_DAYS ? null : mv.startDays,
                weekend: mv.weekend,
              }
            : null,
        day: mode === 'window' ? { from: minutes(mv.dayFrom), to: minutes(mv.dayTo) } : null,
      };
      const fail = (err: Error): void => setError(err.message);
      const done = (p: Poll): void => {
        if (send && p.status === 'draft')
          open.mutate(p.id, {
            onSuccess: (): void => {
              announce(t('polls.sent', { title: p.title }));
              guard.forceClose();
              onSaved(p.id);
            },
            onError: fail,
          });
        else {
          announce(t('polls.saved', { title: p.title }));
          guard.forceClose();
          onSaved(p.id);
        }
      };
      if (poll) {
        // A sent painted poll keeps its kind, days and rules; the server refuses any change to them.
        const { durationMinutes, tz: _tz, mode: m, window, trip, day, slots: s, holds: h, ...rest } = fields;
        const kept = sent && painted;
        update.mutate(
          {
            id: poll.id,
            ...rest,
            ...(!kept && { slots: s, holds: h }),
            ...(!sent && { durationMinutes, mode: m, window, trip, day }),
            ...(removed.length > 0 && { removeGuests: removed }),
          },
          { onSuccess: done, onError: fail },
        );
      } else create.mutate(fields, { onSuccess: done, onError: fail });
    };

  return (
    <FormDrawer
      opened={opened}
      onClose={guard.requestClose}
      guard={guard}
      size="lg"
      title={poll ? t('polls.editTitle') : t('polls.newTitle')}
      icon={<IconCalendarQuestion size={20} />}
    >
      <form id="poll-editor" onSubmit={save(draft)} onInput={dirty} onChange={dirty}>
        <Stack>
          <TextInput
            name="title"
            label={t('polls.fields.title')}
            defaultValue={poll?.title ?? ''}
            maxLength={200}
            required
            data-autofocus
          />
          <Stack gap={4}>
            <SegmentedControl
              aria-label={t('polls.mode.kind')}
              fullWidth
              value={mode}
              disabled={sent}
              data={POLL_MODES.map((m) => ({
                value: m,
                label: t(`polls.mode.${m}`),
                disabled: !modesAllowed && m !== 'slots' && m !== mode,
              }))}
              onChange={(v: string): void => {
                dirty();
                setMode(v as PollMode);
                setModeErrors({});
              }}
            />
            {sent && (
              <Text size="xs" c="dimmed">
                {t('polls.mode.fixed')}
              </Text>
            )}
            {!modesAllowed && !sent && <PlanLock feature="pollModes" />}
          </Stack>
          {mode !== 'trip' && (
            <AmountPicker<'minutes' | 'hours'>
              label={t('polls.fields.length')}
              description={draft ? undefined : t('polls.lengthFixed')}
              icon={<IconClock size={14} aria-hidden />}
              valueText={travelDuration(duration, i18n.language)}
              options={LENGTHS.map((m) => ({
                key: String(m),
                label: travelDuration(m, i18n.language),
                selected: m === duration,
                onSelect: (): void => {
                  dirty();
                  setDuration(m);
                },
              }))}
              units={(['minutes', 'hours'] as const).map((u) => ({
                value: u,
                label: (count: number) => t(`units.${u}`, { count }),
              }))}
              initial={
                duration % 60 === 0 ? { amount: duration / 60, unit: 'hours' } : { amount: duration, unit: 'minutes' }
              }
              min={1}
              preview={(n: number, u: 'minutes' | 'hours'): string =>
                travelDuration(u === 'hours' ? n * 60 : n, i18n.language)
              }
              onCustom={(n: number, u: 'minutes' | 'hours'): string | undefined => {
                const m = u === 'hours' ? n * 60 : n;
                if (m < 5 || m > MAX_MINUTES) return t('polls.lengthRange');
                dirty();
                setDuration(m);
                return undefined;
              }}
              submitLabel={t('editor.travelSet')}
              disabled={!draft}
              withinPortal={false}
            />
          )}
          <LocationText
            defaultValue={poll?.location ?? ''}
            defaultLat={poll?.locationLat ?? null}
            defaultLng={poll?.locationLng ?? null}
            size="sm"
            onDirty={dirty}
          />
          <Textarea
            name="description"
            label={t('editor.description')}
            defaultValue={poll?.description ?? ''}
            maxLength={5000}
            autosize
            minRows={2}
          />

          <Title order={2} size="h4">
            {t('polls.fields.people')}
          </Title>
          <PollPeople
            poll={poll}
            chosen={chosen}
            setChosen={setChosen}
            onRemoveGuest={(id: string): void => setRemoved((was) => [...was, id])}
            dirty={dirty}
          />
          {poll?.status === 'open' && <ShareLinkSection pollId={poll.id} />}
          <NumberInput
            label={t('polls.fields.quorum')}
            description={t('polls.quorumHint', { count: chosen.length + 1 })}
            min={2}
            max={chosen.length + 1}
            value={quorum}
            onChange={(v: number | string): void => {
              dirty();
              setQuorum(v);
            }}
            allowDecimal={false}
          />

          {painted && (
            <>
              <Title order={2} size="h4">
                {t('polls.fields.times')}
              </Title>
              <ModeFields
                mode={mode}
                value={mv}
                disabled={sent}
                errors={modeErrors}
                onChange={(patch: Partial<ModeValue>): void => {
                  dirty();
                  setMv((was) => ({ ...was, ...patch }));
                }}
              />
            </>
          )}
          {!painted && (
            <>
              <Group justify="space-between">
                <Title order={2} size="h4">
                  {t('polls.fields.times')}
                </Title>
                {assistAllowed && (
                  <SuggestTimes
                    durationMinutes={duration}
                    tz={zone}
                    people={members}
                    onAdd={(starts: string[]): void => starts.forEach(addSlot)}
                  />
                )}
              </Group>
              <Text size="xs" c="dimmed">
                {t('polls.gridHint')}
              </Text>
              <SlotGrid
                durationMinutes={duration}
                tz={zone}
                slots={slots}
                people={members.map((x) => x.userId)}
                pollId={poll?.id}
                onAdd={addSlot}
              />
              <Stack
                gap={4}
                component="ul"
                p={0}
                m={0}
                style={{ listStyle: 'none' }}
                aria-label={t('polls.fields.times')}
              >
                {slots.length === 0 && (
                  <Text size="sm" c="dimmed" component="li">
                    {t('polls.noTimes')}
                  </Text>
                )}
                {slots.map((s) => {
                  const label = slotLabel(
                    s,
                    new Date(new Date(s).getTime() + duration * 60_000).toISOString(),
                    i18n.language,
                    zone,
                  );
                  return (
                    <Group component="li" key={s} justify="space-between" wrap="nowrap">
                      <Text size="sm">{label}</Text>
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        aria-label={t('polls.removeTime', { time: label })}
                        onClick={(): void => {
                          dirty();
                          setSlots((was) => was.filter((x) => x !== s));
                        }}
                      >
                        <IconX size={16} aria-hidden />
                      </ActionIcon>
                    </Group>
                  );
                })}
              </Stack>
              <Group align="flex-end" wrap="nowrap">
                <TextInput
                  type="datetime-local"
                  {...secondPicker()}
                  label={t('polls.addTime')}
                  description={t('reminders.zone', { tz: zone })}
                  value={adding}
                  onChange={(e: ChangeEvent<HTMLInputElement>): void => setAdding(e.currentTarget.value)}
                  style={{ flex: 1 }}
                />
                <Button
                  variant="default"
                  disabled={!parseIsoLocal(adding)}
                  onClick={(): void => {
                    const wall = parseIsoLocal(adding);
                    if (wall) addSlot(instantOf(wall, zone).toISOString());
                    setAdding('');
                  }}
                >
                  {t('polls.add')}
                </Button>
              </Group>
            </>
          )}

          <TextInput
            name="deadline"
            type="datetime-local"
            {...secondPicker()}
            label={t('polls.fields.deadline')}
            description={t('polls.deadlineHint')}
            defaultValue={poll?.deadline ? isoLocal(wallOf(new Date(poll.deadline), zone)) : ''}
          />
          {!assistAllowed && !painted && <PlanLock feature="pollAssist" />}
          {!painted && (assistAllowed || holds) && (
            <Checkbox
              label={t('polls.fields.holds')}
              description={t('polls.holdsHint')}
              checked={holds}
              onChange={(e: ChangeEvent<HTMLInputElement>): void => setHolds(e.currentTarget.checked)}
            />
          )}
          <Select
            label={t('polls.fields.calendar')}
            data={writable.map((c) => ({ value: c.id, label: c.name }))}
            value={calendarId ?? writable[0]?.id ?? null}
            onChange={(v: string | null): void => {
              dirty();
              setCalendarId(v);
            }}
            allowDeselect={false}
            comboboxProps={{ withinPortal: false }}
          />
          <FormFooter
            submitLabel={draft ? t('polls.send') : t('polls.saveChanges')}
            submitting={busy}
            onCancel={guard.requestClose}
            error={error && t('polls.saveFailed', { message: error })}
            extra={
              draft && (
                <Button variant="light" loading={busy} onClick={(): void => save(false)()}>
                  {t('polls.saveDraft')}
                </Button>
              )
            }
          />
        </Stack>
      </form>
    </FormDrawer>
  );
}

// Trip and window polls: their rules, painted answers, ranked candidates and the pick. See
// docs/design/phase-7c-poll-modes.md.
import {
  type CandidateResult,
  type Level,
  type PaintDef,
  type Person,
  POLL_LIMITS,
  paintCandidates,
  paintCells,
  rankCandidates,
  ValidationError,
} from '@homa/core';
import type { repo } from '@homa/db';

export type ModeInput = {
  mode: repo.PollRow['mode'];
  window: { from: string; to: string } | null;
  trip: { minNights: number; maxNights: number; startDays: number | null; weekend: boolean } | null;
  day: { from: number; to: number } | null;
  durationMinutes: number;
  slots: readonly unknown[];
  holds: boolean;
};

const spanDays = (w: { from: string; to: string }): number =>
  Temporal.PlainDate.from(w.from).until(Temporal.PlainDate.from(w.to)).days + 1;

/** The mode fields as the API shows them, rebuilt from a stored row. */
export const modeFields = (p: repo.PollRow): Pick<ModeInput, 'window' | 'trip' | 'day'> => ({
  window: p.windowFrom && p.windowTo ? { from: p.windowFrom, to: p.windowTo } : null,
  trip:
    p.mode === 'trip' && p.minNights && p.maxNights
      ? { minNights: p.minNights, maxNights: p.maxNights, startDays: p.startDays, weekend: p.weekend }
      : null,
  day: p.dayFrom !== null && p.dayTo !== null ? { from: p.dayFrom, to: p.dayTo } : null,
});

/** Checks the mode's fields and returns the columns to store (clearing the other modes'). */
export function modeColumns(m: ModeInput): Partial<repo.PollRow> {
  const none = {
    windowFrom: null,
    windowTo: null,
    minNights: null,
    maxNights: null,
    startDays: null,
    weekend: false,
    dayFrom: null,
    dayTo: null,
  };
  if (m.mode === 'slots') return { mode: 'slots', ...none };
  if (m.slots.length) throw new ValidationError('A trip or window poll has no times');
  if (m.holds) throw new ValidationError('Holds are for polls with set times');
  if (!m.window) throw new ValidationError('Choose the days');
  if (m.window.to < m.window.from) throw new ValidationError('The last day must be after the first');
  const limit = m.mode === 'trip' ? POLL_LIMITS.tripDays : POLL_LIMITS.windowDays;
  if (spanDays(m.window) > limit) throw new ValidationError(`The days can span at most ${limit} days`);
  const base = { ...none, mode: m.mode, windowFrom: m.window.from, windowTo: m.window.to };
  if (m.mode === 'trip') {
    if (!m.trip) throw new ValidationError('Choose how many nights');
    return { ...base, ...m.trip };
  }
  if (!m.day) throw new ValidationError('Choose the daily hours');
  if (m.day.to - m.day.from < m.durationMinutes)
    throw new ValidationError('The daily hours are shorter than the length');
  return { ...base, dayFrom: m.day.from, dayTo: m.day.to };
}

/** The poll's painting rules, or null for a slot poll. */
export function paintDef(p: repo.PollRow): PaintDef | null {
  if (p.mode === 'slots' || !p.windowFrom || !p.windowTo) return null;
  if (p.mode === 'trip')
    return {
      mode: 'trip',
      from: p.windowFrom,
      to: p.windowTo,
      tz: p.tz,
      minNights: p.minNights ?? 1,
      maxNights: p.maxNights ?? 1,
      startDays: p.startDays,
      weekend: p.weekend,
    };
  return {
    mode: 'window',
    from: p.windowFrom,
    to: p.windowTo,
    tz: p.tz,
    dayFrom: p.dayFrom ?? 0,
    dayTo: p.dayTo ?? 1440,
    durationMinutes: p.durationMinutes,
  };
}

/** The marks to store: only the poll's own cells, one per cell (the last wins). */
export function cleanMarks(def: PaintDef, marks: readonly { at: Date; level: Level }[]): { at: Date; level: Level }[] {
  const cells = new Set(paintCells(def).map((c) => c.getTime()));
  const out = new Map<number, { at: Date; level: Level }>();
  for (const m of marks) if (cells.has(m.at.getTime())) out.set(m.at.getTime(), m);
  return [...out.values()];
}

/** Ranked candidates for a painted poll's participants and marks. */
export function candidatesFor(
  def: PaintDef,
  participants: readonly Pick<repo.PollParticipantRow, 'id' | 'required'>[],
  marks: readonly repo.PollMarkRow[],
  quorum: number | null,
): CandidateResult[] {
  const people: Person[] = participants.map((x) => ({
    participantId: x.id,
    required: x.required,
    marks: new Map(marks.filter((m) => m.participantId === x.id).map((m) => [m.at.getTime(), m.level])),
  }));
  return rankCandidates(paintCandidates(def), people, quorum);
}

const midnightAfter = (c: Date, tz: string): number =>
  Temporal.Instant.fromEpochMilliseconds(c.getTime()).toZonedDateTimeISO(tz).add({ days: 1 }).epochMilliseconds;

/** Cells busy in `busy`: a half-hour that overlaps it, or a day with more than 4 hours of it. */
export function busyCells(def: PaintDef, busy: readonly { start: Date; end: Date }[]): Date[] {
  const step = def.mode === 'trip' ? null : 30 * 60_000;
  return paintCells(def).filter((c) => {
    const end = step ? c.getTime() + step : midnightAfter(c, def.tz);
    const overlap = busy.reduce(
      (sum, b) => sum + Math.max(0, Math.min(b.end.getTime(), end) - Math.max(b.start.getTime(), c.getTime())),
      0,
    );
    return step ? overlap > 0 : overlap > 4 * 3_600_000;
  });
}

// The planning wizard's state: the step, the range and hours, the picked tasks and estimates, the
// two preview calls and the confirm. The proposal's edits live in useProposal.

import { useNavigate } from '@tanstack/react-router';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLimit } from '@/hooks/billing';
import { useCalendarLocale } from '@/hooks/locale';
import { PlanClashError, useConfirmPlan, usePlanPreview } from '@/hooks/plan';
import { useHomeZone } from '@/hooks/settings';
import type { PlanCandidate, PlanPreview, Settings } from '@/schemas';
import { isoDate, today as todayIn } from '@/services/dates';
import {
  minutesOf,
  newKey,
  PLAN_MAX_TASKS,
  type PlanRange,
  type PlanRangeError,
  type RangeChoice,
  rangeDays,
  rangeError,
  rangeOf,
  replan,
  wallParts,
} from '@/services/plan';
import { useAnnouncer, useLastCalendar, usePlanWizard } from '@/stores';
import { type Proposal, useProposal } from './useProposal';

export type Step = 0 | 1 | 2 | 3;
export type Hours = Settings['planningHours'];

export type PlanModel = {
  step: Step;
  setStep: (s: Step) => void;
  tz: string;
  today: string;
  choice: RangeChoice;
  setChoice: (c: RangeChoice) => void;
  custom: PlanRange;
  setCustom: (r: PlanRange) => void;
  range: PlanRange;
  rangeProblem: PlanRangeError | undefined;
  /** The range ends further ahead than the plan allows. */
  beyondPlan: boolean;
  hours: Hours;
  setHours: (h: Hours) => void;
  hoursProblem: boolean;
  remember: boolean;
  setRemember: (v: boolean) => void;
  replanBlocked: boolean;
  setReplanBlocked: (v: boolean) => void;
  candidates: readonly PlanCandidate[];
  byId: ReadonlyMap<string, PlanCandidate>;
  freeMinutes: number;
  ticked: ReadonlySet<string>;
  toggle: (id: string, on: boolean) => void;
  tickAll: (on: boolean) => void;
  tickedMinutes: number;
  estimateOf: (id: string) => number | null;
  setEstimate: (id: string, minutes: number | null) => void;
  proposal: Proposal;
  /** The message after the server refused some times. */
  clashNotice: boolean;
  /** Range → Tasks and Tasks → Preview each ask the server. */
  loading: boolean;
  error: Error | null;
  next: () => void;
  confirming: boolean;
  confirmError: Error | null;
  confirm: (calendarId: string) => void;
};

/**
 * @example
 * const m = usePlanModel(settings); // then m.next(), m.proposal.moveBy(id, 15), m.confirm(calendarId)
 */
export function usePlanModel(settings: Settings): PlanModel {
  const { t } = useTranslation();
  const tz = useHomeZone();
  const { weekStart } = useCalendarLocale();
  const navigate = useNavigate();
  const close = usePlanWizard((s) => s.close);
  const rememberCalendar = useLastCalendar((s) => s.remember);
  const announce = useAnnouncer((s) => s.announce);
  const preview = usePlanPreview();
  const confirmPlan = useConfirmPlan();
  // The last plan sent and its key: a retry of the same plan keeps the key, so it can't double-book;
  // a changed plan (times, calendar, estimates, hours) gets a new one.
  const sent = useRef<{ body: string; key: string }>(undefined);

  const today = isoDate(todayIn(tz));
  const [step, setStep] = useState<Step>(0);
  const [choice, setChoice] = useState<RangeChoice>('week');
  const [custom, setCustom] = useState<PlanRange>({ from: today, to: today });
  const [hours, setHours] = useState<Hours>(settings.planningHours);
  const [remember, setRemember] = useState(true);
  const [replanBlocked, setReplanBlocked] = useState(false);
  const [candidates, setCandidates] = useState<PlanCandidate[]>([]);
  const [freeMinutes, setFreeMinutes] = useState(0);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [estimates, setEstimates] = useState<Record<string, number | null>>({});
  const [clashNotice, setClashNotice] = useState(false);

  const range = rangeOf(choice, today, weekStart, custom);
  const rangeProblem = rangeError(range, today);
  const planDays = useLimit('planDays');
  // Today counts as the first day.
  const beyondPlan = planDays !== null && !rangeProblem && rangeDays({ from: today, to: range.to }).length > planDays;
  const byId = useMemo(() => new Map(candidates.map((c) => [c.id, c])), [candidates]);
  const estimateOf = (id: string): number | null =>
    id in estimates ? (estimates[id] ?? null) : (byId.get(id)?.estimateMinutes ?? null);
  const proposal = useProposal({ tz, hours, estimateOf });
  const tickedMinutes = [...ticked].reduce((s, id) => s + minutesOf(estimateOf(id)), 0);
  const body = { range, hours, tz, replanBlocked };

  const toTasks = (): void =>
    preview.mutate(body, {
      onSuccess: (p: PlanPreview): void => {
        setCandidates(p.tasks);
        setFreeMinutes(p.freeMinutes);
        setTicked(new Set(p.tasks.filter((c) => c.ticked).map((c) => c.id)));
        setEstimates({});
        setStep(1);
      },
    });

  const toPreview = (): void =>
    preview.mutate(
      { ...body, taskIds: [...ticked] },
      {
        onSuccess: (p: PlanPreview): void => {
          // The server plans with saved estimates; changed ones are planned again here, the same way.
          const changed = [...ticked].some((id) => id in estimates);
          const local = changed
            ? replan({
                tasks: p.tasks
                  .map((c, order) => ({
                    id: c.id,
                    estimateMinutes: estimateOf(c.id),
                    due: c.due ? new Date(c.due) : null,
                    priority: c.priority,
                    order,
                  }))
                  .filter((c) => ticked.has(c.id)),
                busy: p.busy,
                hours,
                range,
                tz,
                now: new Date(),
              })
            : null;
          proposal.reset({
            busy: p.busy,
            blocks: local?.blocks ?? p.proposal.map(({ taskId, start, end }) => ({ taskId, start, end })),
            unplaced: (local?.unplaced as typeof p.unplaced | undefined) ?? p.unplaced,
            suggestions: p.suggestions,
          });
          setClashNotice(false);
          setStep(2);
        },
      },
    );

  const confirm = (calendarId: string): void => {
    const changed = Object.fromEntries(
      Object.entries(estimates).filter(([id, v]) => byId.get(id)?.estimateMinutes !== v),
    );
    const blocks = [...proposal.blocks].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    const saved = settings.planningHours;
    const newHours = hours.from !== saved.from || hours.to !== saved.to || hours.days !== saved.days;
    const plan = {
      calendarId,
      blocks,
      ...(Object.keys(changed).length ? { estimates: changed } : {}),
      // Only hours that differ from the saved ones are worth saving.
      ...(remember && newHours ? { hours } : {}),
    };
    const body = JSON.stringify(plan);
    if (sent.current?.body !== body) sent.current = { body, key: newKey() };
    confirmPlan.mutate(
      { ...plan, idempotencyKey: sent.current.key },
      {
        onSuccess: (): void => {
          rememberCalendar(calendarId);
          close();
          const first = blocks[0] ? wallParts(blocks[0].start, tz).day : range.from;
          void navigate({ to: '/', search: { view: choice === 'today' ? 'day' : 'week', date: first } });
          announce(t('plan.added', { count: blocks.length }));
        },
        onError: (e: Error): void => {
          if (!(e instanceof PlanClashError)) return;
          proposal.markClashes(e.clashes);
          setClashNotice(true);
          setStep(2);
        },
      },
    );
  };

  return {
    step,
    setStep: (s: Step): void => {
      preview.reset();
      confirmPlan.reset();
      setStep(s);
    },
    tz,
    today,
    choice,
    setChoice,
    custom,
    setCustom,
    range,
    rangeProblem,
    beyondPlan,
    hours,
    setHours,
    hoursProblem: hours.from >= hours.to,
    remember,
    setRemember,
    replanBlocked,
    setReplanBlocked,
    candidates,
    byId,
    freeMinutes,
    ticked,
    toggle: (id: string, on: boolean): void =>
      setTicked((was) => {
        if (on && was.size >= PLAN_MAX_TASKS) return was;
        const next = new Set(was);
        if (on) next.add(id);
        else next.delete(id);
        return next;
      }),
    tickAll: (on: boolean): void =>
      setTicked(on ? new Set(candidates.slice(0, PLAN_MAX_TASKS).map((c) => c.id)) : new Set()),
    tickedMinutes,
    estimateOf,
    setEstimate: (id: string, minutes: number | null): void => setEstimates((was) => ({ ...was, [id]: minutes })),
    proposal,
    clashNotice,
    loading: preview.isPending,
    error: preview.error,
    next: (): void => (step === 0 ? toTasks() : toPreview()),
    confirming: confirmPlan.isPending,
    confirmError: confirmPlan.error instanceof PlanClashError ? null : confirmPlan.error,
    confirm,
  };
}

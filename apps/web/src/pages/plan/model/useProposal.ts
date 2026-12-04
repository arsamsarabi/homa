// The proposal being edited in the preview: blocks, tasks without a time, suggestions and clashes.
// It lives in the browser only; nothing is written until Confirm (spec decision 6).
import { useMemo, useState } from 'react';
import type { PlanCandidate, PlanPreview, UnplacedReason } from '@/schemas';
import {
  blockAt,
  clashingIds,
  minutesOf,
  type PlanBlock,
  type PlanInterval,
  type PlanningHours,
  placeOn,
  shift,
  wallParts,
} from '@/services/plan';

export type Unplaced = { taskId: string; reason: UnplacedReason };
export type Suggestion = PlanPreview['suggestions'][number];

export type ProposalInit = {
  busy: PlanInterval[];
  blocks: PlanBlock[];
  unplaced: Unplaced[];
  suggestions: Suggestion[];
};

export type Proposal = {
  busy: readonly PlanInterval[];
  blocks: readonly PlanBlock[];
  unplaced: readonly Unplaced[];
  /** Cards still showing: not dismissed, with tasks not yet added. */
  suggestions: readonly Suggestion[];
  /** Tasks whose time overlaps something: refused by the server, or overlapping here. */
  clashes: ReadonlySet<string>;
  reset: (p: ProposalInit) => void;
  moveBy: (taskId: string, minutes: number) => void;
  /** Starts the task's block at HH:MM on `day` (its own day when left out), adding it if unplaced. */
  placeAt: (taskId: string, time: string, day?: string) => void;
  drop: (taskId: string) => void;
  /** Places a suggested task on the day; false when nothing fits any more. */
  add: (task: PlanCandidate, order: number, day: string) => boolean;
  dismiss: (day: string) => void;
  markClashes: (ids: readonly string[]) => void;
};

const EMPTY: ProposalInit = { busy: [], blocks: [], unplaced: [], suggestions: [] };

/**
 * @example
 * const p = useProposal({ tz, hours, estimateOf });
 * p.reset({ busy, blocks, unplaced, suggestions });
 * p.moveBy(taskId, -15);
 */
export function useProposal(o: {
  tz: string;
  hours: PlanningHours;
  estimateOf: (taskId: string) => number | null;
}): Proposal {
  const [init, setInit] = useState<ProposalInit>(EMPTY);
  const [blocks, setBlocks] = useState<PlanBlock[]>([]);
  const [unplaced, setUnplaced] = useState<Unplaced[]>([]);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const [refused, setRefused] = useState<ReadonlySet<string>>(new Set());

  // An edited block is no longer the one the server refused.
  const edited = (taskId: string): void =>
    setRefused((was) => (was.has(taskId) ? new Set([...was].filter((id) => id !== taskId)) : was));
  const replace = (b: PlanBlock): void => {
    edited(b.taskId);
    setBlocks((was) => [...was.filter((x) => x.taskId !== b.taskId), b]);
    setUnplaced((was) => was.filter((u) => u.taskId !== b.taskId));
  };

  const clashes = useMemo(() => new Set([...refused, ...clashingIds(blocks, init.busy)]), [refused, blocks, init.busy]);
  const suggestions = useMemo(() => {
    const placed = new Set(blocks.map((b) => b.taskId));
    return init.suggestions
      .filter((s) => !dismissed.has(s.day))
      .map((s) => ({ ...s, taskIds: s.taskIds.filter((id) => !placed.has(id)) }))
      .filter((s) => s.taskIds.length > 0);
  }, [init.suggestions, dismissed, blocks]);

  return {
    busy: init.busy,
    blocks,
    unplaced,
    suggestions,
    clashes,
    reset: (p: ProposalInit): void => {
      setInit(p);
      setBlocks(p.blocks);
      setUnplaced(p.unplaced);
      setDismissed(new Set());
      setRefused(new Set());
    },
    moveBy: (taskId: string, minutes: number): void => {
      const b = blocks.find((x) => x.taskId === taskId);
      if (b) replace(shift(b, minutes));
    },
    placeAt: (taskId: string, time: string, day?: string): void => {
      const b = blocks.find((x) => x.taskId === taskId);
      const on = day ?? (b ? wallParts(b.start, o.tz).day : undefined);
      if (!on || !/^\d{2}:\d{2}$/.test(time)) return;
      const minutes = b ? (Date.parse(b.end) - Date.parse(b.start)) / 60_000 : minutesOf(o.estimateOf(taskId));
      replace(blockAt(taskId, on, time, minutes, o.tz));
    },
    drop: (taskId: string): void => {
      edited(taskId);
      setBlocks((was) => was.filter((b) => b.taskId !== taskId));
      setUnplaced((was) => was.filter((u) => u.taskId !== taskId));
    },
    add: (task: PlanCandidate, order: number, day: string): boolean => {
      const b = placeOn(
        { id: task.id, estimateMinutes: o.estimateOf(task.id), due: null, priority: task.priority, order },
        day,
        { busy: init.busy, blocks, hours: o.hours, tz: o.tz, now: new Date() },
      );
      if (b) replace(b);
      return b !== null;
    },
    dismiss: (day: string): void => setDismissed((was) => new Set([...was, day])),
    markClashes: (ids: readonly string[]): void => setRefused(new Set(ids)),
  };
}

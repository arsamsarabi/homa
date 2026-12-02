import { useRef, useState } from 'react';
import type { Scope } from '@/schemas';

export type ScopeQuestion = { action: 'change' | 'delete'; allowed: Scope[] };
/** What to do with a deleted routine session: find another time, or just skip it. */
export type RunChoice = 'refill' | 'skip';
export type ScopePrompt = {
  question: ScopeQuestion | undefined;
  /** Asks which occurrences a change or delete applies to; null means cancelled. */
  ask: (action: ScopeQuestion['action'], allowed: Scope[]) => Promise<Scope | null>;
  answer: (scope: Scope | null) => void;
  /** A routine session is being deleted: asks whether to find another time; null means cancelled. */
  runQuestion: boolean;
  askRun: () => Promise<RunChoice | null>;
  answerRun: (choice: RunChoice | null) => void;
};

/** The "this event, this and following, or all?" question for recurring events. */
export function useScopePrompt(): ScopePrompt {
  const [question, setQuestion] = useState<ScopeQuestion>();
  const resolver = useRef<(s: Scope | null) => void>(undefined);
  const [runQuestion, setRunQuestion] = useState(false);
  const runResolver = useRef<(c: RunChoice | null) => void>(undefined);
  return {
    runQuestion,
    askRun: (): Promise<RunChoice | null> =>
      new Promise<RunChoice | null>((resolve) => {
        runResolver.current?.(null);
        runResolver.current = resolve;
        setRunQuestion(true);
      }),
    answerRun: (choice: RunChoice | null): void => {
      runResolver.current?.(choice);
      runResolver.current = undefined;
      setRunQuestion(false);
    },
    question,
    ask: (action: ScopeQuestion['action'], allowed: Scope[]): Promise<Scope | null> =>
      new Promise<Scope | null>((resolve) => {
        resolver.current?.(null); // a newer question cancels an unanswered one
        resolver.current = resolve;
        setQuestion({ action, allowed });
      }),
    answer: (scope: Scope | null): void => {
      resolver.current?.(scope);
      resolver.current = undefined;
      setQuestion(undefined);
    },
  };
}

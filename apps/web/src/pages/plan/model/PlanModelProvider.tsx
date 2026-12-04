import { createContext, type JSX, type ReactNode, useContext } from 'react';
import type { Settings } from '@/schemas';
import { type PlanModel, usePlanModel } from './usePlanModel';

const PlanModelContext = createContext<PlanModel | null>(null);

/** Builds the wizard's model once and shares it with the steps. */
export function PlanModelProvider({ settings, children }: { settings: Settings; children: ReactNode }): JSX.Element {
  return <PlanModelContext.Provider value={usePlanModel(settings)}>{children}</PlanModelContext.Provider>;
}

export function usePlan(): PlanModel {
  const model = useContext(PlanModelContext);
  if (!model) throw new Error('usePlan must be used inside PlanModelProvider');
  return model;
}

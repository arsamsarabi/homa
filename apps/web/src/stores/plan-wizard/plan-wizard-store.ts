// Whether the planning wizard is open. It's mounted once in the app layout, so the Tasks page, the
// calendar toolbar and the command palette all open the same one.
import { create, type StoreApi, type UseBoundStore } from 'zustand';

export type PlanWizardState = { opened: boolean; open: () => void; close: () => void };

export const usePlanWizard: UseBoundStore<StoreApi<PlanWizardState>> = create<PlanWizardState>()((set) => ({
  opened: false,
  open: (): void => set({ opened: true }),
  close: (): void => set({ opened: false }),
}));

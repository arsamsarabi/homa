// The welcome's progress in this browser, per account, so a reload carries on where it was.
/** Where a person got to, per account, so a reload carries on from the same step. */
const stepKey = (userId: string): string => `homa-welcome-step:${userId}`;

export const savedStep = (userId: string | undefined): number => {
  if (!userId) return 0;
  try {
    return Number(localStorage.getItem(stepKey(userId))) || 0;
  } catch {
    return 0; // storage blocked: start at the beginning
  }
};

/** Forgets the saved step, once the welcome is done. */
export const clearWelcomeStep = (userId: string | undefined): void => {
  if (!userId) return;
  try {
    localStorage.removeItem(stepKey(userId));
  } catch {
    // storage blocked: nothing was saved
  }
};

/** Remembers the step the person is on. */
export const saveStep = (userId: string | undefined, step: number): void => {
  if (!userId) return;
  try {
    localStorage.setItem(stepKey(userId), String(step));
  } catch {
    // storage blocked: a reload starts over, as before
  }
};

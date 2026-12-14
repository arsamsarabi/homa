// The date-jump popover's opener, so the command palette can open the same popup later.

let opener: (() => void) | undefined;
let pending = false;

/** Opens the calendar date popup. If the toolbar is not mounted yet, opens when it mounts. */
export function openCalendarDateJump(): void {
  if (opener) {
    pending = false;
    opener();
    return;
  }
  pending = true;
}

/** Registers the toolbar's open handler. Returns the matching unbind. */
export function bindCalendarDateJump(open: () => void): () => void {
  opener = open;
  if (pending) {
    pending = false;
    open();
  }
  return (): void => {
    if (opener === open) opener = undefined;
  };
}

// The new-event opener, so the command palette can start a new event on the calendar.

let opener: (() => void) | undefined;
let pending = false;

/** Opens a new event. If the calendar is not mounted yet, opens when it mounts. */
export function openCalendarNewEvent(): void {
  if (opener) {
    pending = false;
    opener();
    return;
  }
  pending = true;
}

/** Registers the calendar's new-event handler. Returns the matching unbind. */
export function bindCalendarNewEvent(open: () => void): () => void {
  opener = open;
  if (pending) {
    pending = false;
    open();
  }
  return (): void => {
    if (opener === open) opener = undefined;
  };
}

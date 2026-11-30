// The finalized poll's time as an .ics, for guests: they have no Homa calendar to get a copy in.
import { serializeEvent } from '@homa/core';
import type { repo } from '@homa/db';

export const pollIcs = (
  poll: Pick<repo.PollRow, 'id' | 'title' | 'description' | 'location' | 'tz'>,
  slot: Pick<repo.PollSlotRow, 'startAt' | 'endAt'>,
): string =>
  serializeEvent({
    uid: `poll-${poll.id}@homa`,
    summary: poll.title,
    description: poll.description,
    location: poll.location,
    startAt: slot.startAt,
    endAt: slot.endAt,
    allDay: false,
    tz: poll.tz,
    rrule: null,
    exdates: [],
    rdates: [],
  });

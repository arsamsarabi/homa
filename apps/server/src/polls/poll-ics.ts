// The finalized poll's time as an .ics, for guests: they have no Homa calendar to get a copy in.
import { serializeEvent } from '@homa/core';
import type { repo } from '@homa/db';

export const pollIcs = (
  poll: Pick<repo.PollRow, 'id' | 'title' | 'description' | 'location' | 'tz'>,
  pick: { start: Date; end: Date; allDay: boolean },
): string =>
  serializeEvent({
    uid: `poll-${poll.id}@homa`,
    summary: poll.title,
    description: poll.description,
    location: poll.location,
    startAt: pick.start,
    endAt: pick.end,
    allDay: pick.allDay,
    tz: pick.allDay ? 'UTC' : poll.tz,
    rrule: null,
    exdates: [],
    rdates: [],
  });

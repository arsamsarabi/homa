import type { JSX } from 'react';
import { usePollMutations, usePollPrefill } from '@/hooks/polls';
import { useHomeZone } from '@/hooks/settings';
import type { Poll } from '@/schemas';
import { type BallotAnswer, BallotForm } from './BallotForm';

/** A signed-in participant's ballot: your home zone, your calendar's clashes and the holds switch. */
export function MemberBallot({ poll }: { poll: Poll }): JSX.Element {
  const tz = useHomeZone();
  const me = poll.participants.find((x) => x.id === poll.me.participantId);
  const prefill = usePollPrefill(poll.id, !me?.responded);
  const { answer } = usePollMutations();
  return (
    <BallotForm
      poll={poll}
      tz={tz}
      clashes={prefill.data}
      withHolds
      saving={answer.isPending}
      onSave={(b: BallotAnswer): Promise<void> => answer.mutateAsync({ id: poll.id, ...b }).then(() => undefined)}
    />
  );
}

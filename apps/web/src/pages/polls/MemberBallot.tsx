import type { JSX } from 'react';
import { type PaintMark, usePollMutations, usePollPrefill } from '@/hooks/polls';
import { useHomeZone } from '@/hooks/settings';
import type { Poll } from '@/schemas';
import { type BallotAnswer, BallotForm } from './BallotForm';
import { PaintBallot } from './PaintBallot';

/** A signed-in participant's ballot: your home zone, your calendar's clashes and the holds switch. */
export function MemberBallot({ poll }: { poll: Poll }): JSX.Element {
  const tz = useHomeZone();
  const me = poll.participants.find((x) => x.id === poll.me.participantId);
  const prefill = usePollPrefill(poll.id, !me?.responded);
  const { answer, mark } = usePollMutations();
  if (poll.mode !== 'slots')
    return (
      <PaintBallot
        poll={poll}
        busy={prefill.data?.cells}
        saving={mark.isPending}
        onSave={(marks: PaintMark[]): Promise<void> => mark.mutateAsync({ id: poll.id, marks }).then(() => undefined)}
      />
    );
  return (
    <BallotForm
      poll={poll}
      tz={tz}
      clashes={prefill.data?.cannot}
      withHolds
      saving={answer.isPending}
      onSave={(b: BallotAnswer): Promise<void> => answer.mutateAsync({ id: poll.id, ...b }).then(() => undefined)}
    />
  );
}

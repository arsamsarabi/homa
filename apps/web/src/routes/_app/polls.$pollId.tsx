import { createFileRoute } from '@tanstack/react-router';
import { PollPage } from '@/pages/polls';
import { PollSearchSchema } from '@/schemas';

export const Route = createFileRoute('/_app/polls/$pollId')({ validateSearch: PollSearchSchema, component: PollPage });

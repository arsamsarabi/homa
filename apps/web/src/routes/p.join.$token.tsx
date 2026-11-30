import { createFileRoute } from '@tanstack/react-router';
import { JoinPollPage } from '@/pages/guest-poll';

export const Route = createFileRoute('/p/join/$token')({ component: JoinPollPage });

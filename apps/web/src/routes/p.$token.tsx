import { createFileRoute } from '@tanstack/react-router';
import { GuestPollPage } from '@/pages/guest-poll';
import { GuestPollSearchSchema } from '@/schemas';

export const Route = createFileRoute('/p/$token')({ validateSearch: GuestPollSearchSchema, component: GuestPollPage });

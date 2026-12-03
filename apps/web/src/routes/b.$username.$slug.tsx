import { createFileRoute } from '@tanstack/react-router';
import { PublicBookingPage } from '@/pages/public-booking';

export const Route = createFileRoute('/b/$username/$slug')({ component: PublicBookingPage });

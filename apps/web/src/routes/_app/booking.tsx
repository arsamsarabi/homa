import { createFileRoute } from '@tanstack/react-router';
import { BookingPage } from '@/pages/booking';

export const Route = createFileRoute('/_app/booking')({ component: BookingPage });

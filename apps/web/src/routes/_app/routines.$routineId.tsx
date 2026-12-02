import { createFileRoute } from '@tanstack/react-router';
import { RoutinePage } from '@/pages/routines';

export const Route = createFileRoute('/_app/routines/$routineId')({ component: RoutinePage });

import { createFileRoute } from '@tanstack/react-router';
import { RoutinesPage } from '@/pages/routines';
import { RoutinesSearchSchema } from '@/schemas';

export const Route = createFileRoute('/_app/routines/')({
  validateSearch: RoutinesSearchSchema,
  component: RoutinesPage,
});

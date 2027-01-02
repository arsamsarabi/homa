import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { loadSession } from '@/lib/router';
import { JoinFamilyPage } from '@/pages/family-join';

const Search = z.object({ token: z.string().optional().catch(undefined) });

export const Route = createFileRoute('/family/join')({
  beforeLoad: loadSession,
  validateSearch: Search,
  component: JoinFamilyPage,
});

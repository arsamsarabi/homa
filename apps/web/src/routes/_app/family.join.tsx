import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { JoinFamilyPage } from '@/pages/family-join';

const Search = z.object({ token: z.string().optional().catch(undefined) });

export const Route = createFileRoute('/_app/family/join')({ validateSearch: Search, component: JoinFamilyPage });

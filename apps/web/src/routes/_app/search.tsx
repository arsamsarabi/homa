import { createFileRoute } from '@tanstack/react-router';
import { SearchPage } from '@/pages/search';
import { SearchPageSchema } from '@/schemas';

export const Route = createFileRoute('/_app/search')({ validateSearch: SearchPageSchema, component: SearchPage });

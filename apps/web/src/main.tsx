import '@mantine/core/styles.css';
import '@mantine/dates/styles.css';
import '@mantine/notifications/styles.css';
import '@mantine/spotlight/styles.css';
import '@fontsource/vazirmatn/400.css';
import '@fontsource/vazirmatn/700.css';
import '@/styles/fonts.css';
import '@/styles/global.css';
import '@/lib/i18n';
import { DirectionProvider } from '@mantine/core';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createQueryClient } from '@/lib/query';
import { createAppRouter } from '@/lib/router';
import { ThemedApp } from '@/styles';

const queryClient = createQueryClient();
const router = createAppRouter(queryClient);
const root = document.getElementById('root');
if (!root) throw new Error('#root is missing from index.html');

createRoot(root).render(
  <StrictMode>
    <DirectionProvider detectDirection>
      <QueryClientProvider client={queryClient}>
        <ThemedApp router={router} />
      </QueryClientProvider>
    </DirectionProvider>
  </StrictMode>,
);

import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { useQuery } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { type JSX, useEffect, useSyncExternalStore } from 'react';
import { ErrorBoundary } from '@/components';
import { sessionQuery } from '@/hooks/session';
import { settingsQuery, usePersistSystemPalette } from '@/hooks/settings';
import type { AppRouter } from '@/lib/router';
import { isSignedOutPalettePath, resolvePalette, type Scheme, setCurrentPalette } from '@/services/palettes';
import { resolverFor, themeFor } from './palette-theme';

function subscribePath(router: AppRouter, onStoreChange: () => void): () => void {
  return router.history.subscribe(onStoreChange);
}

function useRouterPath(router: AppRouter): string {
  return useSyncExternalStore(
    (onStoreChange) => subscribePath(router, onStoreChange),
    () => router.state.location.pathname,
    () => router.state.location.pathname,
  );
}

function systemScheme(): Scheme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function useSystemScheme(): Scheme {
  return useSyncExternalStore(
    (onStoreChange) => {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', onStoreChange);
      return (): void => mq.removeEventListener('change', onStoreChange);
    },
    systemScheme,
    (): Scheme => 'light',
  );
}

type ThemedAppProps = {
  router: AppRouter;
  env?: 'default' | 'test';
};

/** Chooses Homa or a named palette, then renders Mantine and the router. Must sit inside QueryClientProvider. */
export function ThemedApp({ router, env }: ThemedAppProps): JSX.Element {
  const path = useRouterPath(router);
  const session = useQuery(sessionQuery);
  const signedIn = Boolean(session.data);
  const publicLook = isSignedOutPalettePath(path) || !signedIn;
  const settings = useQuery({ ...settingsQuery, enabled: signedIn && !publicLook });
  const device = useSystemScheme();
  const preference = publicLook ? 'system' : (settings.data?.palette ?? 'system');
  const palette = resolvePalette(preference, device);
  usePersistSystemPalette(signedIn && !publicLook, settings.data?.palette, device);

  useEffect(() => {
    setCurrentPalette(palette);
    document.documentElement.dataset.palette = palette.id;
    document.documentElement.style.colorScheme = palette.scheme;
  }, [palette]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      document.getElementById('boot-splash')?.remove();
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <MantineProvider
      theme={themeFor(palette)}
      cssVariablesResolver={resolverFor(palette)}
      forceColorScheme={palette.scheme}
      env={env}
    >
      <Notifications position="bottom-right" zIndex={env === 'test' ? undefined : 400} />
      <ErrorBoundary>
        <RouterProvider router={router} />
      </ErrorBoundary>
    </MantineProvider>
  );
}

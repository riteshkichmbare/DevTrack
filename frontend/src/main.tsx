import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router } from './router';
import { Toaster } from '@/components/ui/sonner';
import { AUTH_QUERY_KEY } from '@/hooks/useAuth';
import { hideSplashWhenReady } from '@/lib/splash';
import { getMe } from '@/services/auth';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

/**
 * Development only: when VITE_ENABLE_MOCKS=true, fake the organization API in the browser
 * (src/mocks) until the real backend endpoints exist. Never runs in a production build.
 */
async function enableMocking() {
  if (!import.meta.env.DEV || import.meta.env.VITE_ENABLE_MOCKS !== 'true') return;
  const { worker } = await import('./mocks/browser');
  await worker.start({ onUnhandledFrame: 'bypass', quiet: true });
  console.info('[DevTrack] Mock API enabled for organizations. Reset with __devtrackMocks.reset()');
}

await enableMocking();

// Start the "who is logged in?" check while the splash is showing. useAuth() reads the
// same cached result, so pages render straight away without a loading spinner.
const authReady = queryClient.prefetchQuery({ queryKey: AUTH_QUERY_KEY, queryFn: getMe, retry: false });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster richColors position="top-right" />
    </QueryClientProvider>
  </StrictMode>,
);

hideSplashWhenReady(authReady);

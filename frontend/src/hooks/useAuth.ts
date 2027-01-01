import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import * as authService from '@/services/auth';
import { ApiRequestError } from '@/services/api';
import type { User } from '@/types/auth';
import { clearLastOrgId } from '@/lib/lastOrg';
import { disconnectSocket } from '@/lib/realtime';
import { clearLoggedOutOnPurpose, markLoggedOutOnPurpose } from '@/lib/authRedirect';

export const AUTH_QUERY_KEY = ['auth', 'me'] as const;

/** Current user, loaded from GET /auth/me (cookie-based session). */
export function useAuth() {
  const query = useQuery({
    queryKey: AUTH_QUERY_KEY,
    queryFn: authService.getMe,
    staleTime: 5 * 60 * 1000,
    // A failed check (rate limited, server down) must not be repeated by every component that
    // mounts: the route guards swap the page for a loader while it runs, which remounts those
    // components, which would check again, in an endless loop. It is retried a couple of times
    // with a pause instead, and a reload or logging in starts fresh.
    retryOnMount: false,
    retry: (failures, error) =>
      failures < 2 && (!(error instanceof ApiRequestError) || error.status === 429 || error.status >= 500),
    retryDelay: (attempt) => 1000 * 2 ** attempt,
  });

  const user = query.data ?? null;
  return {
    user,
    isLoggedIn: Boolean(user),
    isLoading: query.isLoading,
    isError: query.isError,
  };
}

/** Drops the live connection and every cached answer, so nothing from one session shows in the next. */
function forgetSessionData(queryClient: QueryClient) {
  disconnectSocket();
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
}

/**
 * A user has just logged in or signed up. A session that simply expired leaves the previous
 * user's organizations and tasks in the cache, so clear them before showing anything.
 */
function startSession(queryClient: QueryClient, user: User) {
  forgetSessionData(queryClient);
  clearLoggedOutOnPurpose();
  queryClient.setQueryData(AUTH_QUERY_KEY, user);
}

/** Logged out or account deleted: clear everything, including the remembered organization. */
function endSession(queryClient: QueryClient) {
  forgetSessionData(queryClient);
  markLoggedOutOnPurpose();
  queryClient.setQueryData(AUTH_QUERY_KEY, null);
  clearLastOrgId();
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: authService.login, onSuccess: (user) => startSession(queryClient, user) });
}

export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: authService.register, onSuccess: (user) => startSession(queryClient, user) });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: authService.logout, onSettled: () => endSession(queryClient) });
}

/**
 * The "Log out" button: logs out, says so and goes to the login page. If the server could not be
 * reached the app is still cleared, but the session cookie may survive, so say that instead.
 */
export function useLogOutAndLeave() {
  const logout = useLogout();
  const navigate = useNavigate();
  const logOut = () =>
    logout.mutate(undefined, {
      onSuccess: () => toast.success('Logged out'),
      onError: () => toast.error('Could not reach the server. Log out again before leaving a shared computer.'),
      onSettled: () => navigate('/login', { replace: true }),
    });
  return { logOut, isPending: logout.isPending };
}

/** Deletes the account; afterwards everything is cleared exactly as after logging out. */
export function useDeleteAccount() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: authService.deleteAccount, onSuccess: () => endSession(queryClient) });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: authService.updateProfile,
    onSuccess: (user) => queryClient.setQueryData(AUTH_QUERY_KEY, user),
  });
}

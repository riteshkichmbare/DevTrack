import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as authService from '@/services/auth';
import { ApiRequestError } from '@/services/api';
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

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: authService.login,
    onSuccess: (user) => {
      disconnectSocket(); // a fresh connection for this user, never a previous one's
      clearLoggedOutOnPurpose();
      queryClient.setQueryData(AUTH_QUERY_KEY, user);
    },
  });
}

export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: authService.register,
    onSuccess: (user) => {
      disconnectSocket();
      clearLoggedOutOnPurpose();
      queryClient.setQueryData(AUTH_QUERY_KEY, user);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: authService.logout,
    onSettled: () => {
      disconnectSocket();
      markLoggedOutOnPurpose();
      queryClient.setQueryData(AUTH_QUERY_KEY, null);
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
      clearLastOrgId();
    },
  });
}

/** Deletes the account; afterwards everything is cleared exactly as after logging out. */
export function useDeleteAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: authService.deleteAccount,
    onSuccess: () => {
      disconnectSocket();
      markLoggedOutOnPurpose();
      queryClient.setQueryData(AUTH_QUERY_KEY, null);
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
      clearLastOrgId();
    },
  });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: authService.updateProfile,
    onSuccess: (user) => queryClient.setQueryData(AUTH_QUERY_KEY, user),
  });
}

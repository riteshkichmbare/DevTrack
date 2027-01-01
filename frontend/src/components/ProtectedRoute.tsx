import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { isLoggedOutOnPurpose } from '@/lib/authRedirect';
import { FullPageLoader } from './FullPageLoader';

/** Only logged-in users can see child routes. Others go to /login. */
export function ProtectedRoute() {
  const { isLoggedIn, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <FullPageLoader />;
  if (!isLoggedIn) {
    // Remember the page only when the visitor was sent here, not after clicking "Log out".
    // The whole address, so an emailed link like …/board?task=WEB-12 opens the task after logging in.
    const from = location.pathname + location.search + location.hash;
    const state = isLoggedOutOnPurpose() ? undefined : { from };
    return <Navigate to="/login" replace state={state} />;
  }
  return <Outlet />;
}

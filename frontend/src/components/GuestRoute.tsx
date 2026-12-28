import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { getPostLoginPath } from '@/lib/authRedirect';
import { FullPageLoader } from './FullPageLoader';

/** Login/register pages: logged-in users are sent on, to the same place LoginPage would send them. */
export function GuestRoute() {
  const { isLoggedIn, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <FullPageLoader />;
  if (isLoggedIn) return <Navigate to={getPostLoginPath(location.state)} replace />;
  return <Outlet />;
}

import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { FullPageLoader } from './FullPageLoader';

/** Login/register pages: logged-in users are sent to the app instead. */
export function GuestRoute() {
  const { isLoggedIn, isLoading } = useAuth();

  if (isLoading) return <FullPageLoader />;
  if (isLoggedIn) return <Navigate to="/app" replace />;
  return <Outlet />;
}

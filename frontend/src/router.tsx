import { createBrowserRouter } from 'react-router-dom';
import { PublicLayout } from './layouts/PublicLayout';
import { AppLayout } from './layouts/AppLayout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { GuestRoute } from './components/GuestRoute';
import { AppHome } from './components/AppHome';
import { OrgRoute } from './components/OrgRoute';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { DashboardPage } from './pages/DashboardPage';
import { OrgSettingsPage } from './pages/OrgSettingsPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { ProjectDetailPage } from './pages/ProjectDetailPage';
import { BoardPage } from './pages/BoardPage';
import { ProfileSettingsPage } from './pages/ProfileSettingsPage';
import { MembersPage } from './pages/MembersPage';
import { AcceptInvitePage } from './pages/AcceptInvitePage';
import { NotFoundPage } from './pages/NotFoundPage';

export const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    children: [
      { path: '/', element: <LandingPage /> },
      // Not behind GuestRoute: these must also work for a logged-in user
      // (a reset link from an email; "Change password" from the profile page).
      { path: '/reset-password', element: <ResetPasswordPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
      // The emailed invitation link. Logged-out visitors log in or register, then come back here.
      { path: '/invite/:token', element: <AcceptInvitePage /> },
      {
        // Logged-in users are redirected to /app
        element: <GuestRoute />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/register', element: <RegisterPage /> },
        ],
      },
    ],
  },
  {
    // Logged-out users are redirected to /login
    element: <ProtectedRoute />,
    children: [
      // New users without an organization create one here.
      { path: '/onboarding', element: <OnboardingPage /> },
      {
        path: '/app',
        element: <AppLayout />,
        children: [
          // Picks an organization: onboarding, the last used one, or the first.
          { index: true, element: <AppHome /> },
          { path: 'settings/profile', element: <ProfileSettingsPage /> },
          {
            // Every organization page lives under /app/o/:orgId
            path: 'o/:orgId',
            element: <OrgRoute />,
            children: [
              { index: true, element: <DashboardPage /> },
              { path: 'members', element: <MembersPage /> },
              { path: 'settings', element: <OrgSettingsPage /> },
              { path: 'projects', element: <ProjectsPage /> },
              { path: 'projects/:projectId', element: <ProjectDetailPage /> },
              // ?task=<id> opens the task panel; ?q=&assignee=&priority=&label=&view= filter the board.
              { path: 'projects/:projectId/board', element: <BoardPage /> },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
]);

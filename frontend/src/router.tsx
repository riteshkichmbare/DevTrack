import { createBrowserRouter } from 'react-router-dom';
import { PublicLayout } from './layouts/PublicLayout';
import { AuthModalLayout } from './layouts/AuthModalLayout';
import { AppLayout } from './layouts/AppLayout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { GuestRoute } from './components/GuestRoute';
import { AppHome } from './components/AppHome';
import { OrgRoute } from './components/OrgRoute';
import { RouteError } from './components/RouteError';
import { LegacyOrgRedirect } from './components/LegacyOrgRedirect';
import { ProjectKeyRoute } from './components/ProjectKeyRoute';

/*
 * Every page is its own chunk, downloaded the first time it is opened (route `lazy`), so the
 * first load only fetches the layouts and the page being shown. prefetchPages() warms the rest
 * once the browser is idle, so later navigation is still instant.
 */
const pages = {
  landing: () => import('./pages/LandingPage').then((m) => ({ Component: m.LandingPage })),
  login: () => import('./pages/LoginPage').then((m) => ({ Component: m.LoginPage })),
  register: () => import('./pages/RegisterPage').then((m) => ({ Component: m.RegisterPage })),
  forgotPassword: () => import('./pages/ForgotPasswordPage').then((m) => ({ Component: m.ForgotPasswordPage })),
  resetPassword: () => import('./pages/ResetPasswordPage').then((m) => ({ Component: m.ResetPasswordPage })),
  acceptInvite: () => import('./pages/AcceptInvitePage').then((m) => ({ Component: m.AcceptInvitePage })),
  onboarding: () => import('./pages/OnboardingPage').then((m) => ({ Component: m.OnboardingPage })),
  dashboard: () => import('./pages/DashboardPage').then((m) => ({ Component: m.DashboardPage })),
  members: () => import('./pages/MembersPage').then((m) => ({ Component: m.MembersPage })),
  orgSettings: () => import('./pages/OrgSettingsPage').then((m) => ({ Component: m.OrgSettingsPage })),
  projects: () => import('./pages/ProjectsPage').then((m) => ({ Component: m.ProjectsPage })),
  projectDetail: () => import('./pages/ProjectDetailPage').then((m) => ({ Component: m.ProjectDetailPage })),
  board: () => import('./pages/BoardPage').then((m) => ({ Component: m.BoardPage })),
  profile: () => import('./pages/ProfileSettingsPage').then((m) => ({ Component: m.ProfileSettingsPage })),
  privacy: () => import('./pages/LegalPages').then((m) => ({ Component: m.PrivacyPage })),
  terms: () => import('./pages/LegalPages').then((m) => ({ Component: m.TermsPage })),
  notFound: () => import('./pages/NotFoundPage').then((m) => ({ Component: m.NotFoundPage })),
};

/** Downloads every page chunk in the background (call when the browser is idle). */
export function prefetchPages() {
  for (const load of Object.values(pages)) void load().catch(() => undefined);
}

export const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    errorElement: <RouteError />,
    children: [
      { path: '/', lazy: pages.landing },
      { path: '/privacy', lazy: pages.privacy },
      { path: '/terms', lazy: pages.terms },
      // The emailed invitation link. Logged-out visitors log in or register, then come back here.
      { path: '/invite/:token', lazy: pages.acceptInvite },
      {
        // These forms pop up over the landing page. The shared transition key keeps the pop-up
        // (and the page behind it) mounted while moving between them.
        element: <AuthModalLayout />,
        handle: { transitionKey: 'auth-modal' },
        children: [
          // Not behind GuestRoute: these must also work for a logged-in user (a reset link from an email).
          { path: '/reset-password', lazy: pages.resetPassword },
          { path: '/forgot-password', lazy: pages.forgotPassword },
          {
            // Logged-in users are redirected to /app
            element: <GuestRoute />,
            children: [
              { path: '/login', lazy: pages.login },
              { path: '/register', lazy: pages.register },
            ],
          },
        ],
      },
    ],
  },
  {
    // Logged-out users are redirected to /login
    element: <ProtectedRoute />,
    errorElement: <RouteError />,
    children: [
      // New users without an organization create one here.
      { path: '/onboarding', lazy: pages.onboarding },
      {
        path: '/app',
        element: <AppLayout />,
        children: [
          // Picks an organization: onboarding, the last used one, or the first.
          { index: true, element: <AppHome /> },
          { path: 'settings/profile', lazy: pages.profile },
          // Old id links (notifications, emails, bookmarks) are rewritten to readable ones.
          { path: 'o/:orgId/*', element: <LegacyOrgRedirect /> },
          {
            // Every organization page lives under /app/:orgSlug (the organization's slug, e.g. acme-labs).
            path: ':orgSlug',
            element: <OrgRoute />,
            children: [
              { index: true, lazy: pages.dashboard },
              { path: 'members', lazy: pages.members },
              { path: 'settings', lazy: pages.orgSettings },
              { path: 'projects', lazy: pages.projects },
              {
                // :projectKey is the project's key (WEB); ProjectKeyRoute finds the project.
                path: 'projects/:projectKey',
                element: <ProjectKeyRoute />,
                children: [
                  { index: true, lazy: pages.projectDetail },
                  // ?task=<KEY-12> opens the task panel; ?q=&assignee=&priority=&label=&view= filter the board.
                  { path: 'board', lazy: pages.board },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', lazy: pages.notFound, errorElement: <RouteError /> },
]);

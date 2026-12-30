import { Navigate, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Logo } from '@/components/Logo';
import { UserMenu } from '@/components/UserMenu';
import { FullPageLoader } from '@/components/FullPageLoader';
import { CreateOrganizationForm } from '@/components/CreateOrganizationForm';
import { useAuth } from '@/hooks/useAuth';
import { useOrganizations } from '@/hooks/useOrganizations';

/** First stop for a new user with no organization yet. */
export function OnboardingPage() {
  const { user } = useAuth();
  const { data: orgs, isLoading } = useOrganizations();
  const navigate = useNavigate();

  if (isLoading) return <FullPageLoader />;
  // Already belongs to an organization (e.g. opened /onboarding by hand): go to the app.
  if (orgs && orgs.length > 0) return <Navigate to="/app" replace />;

  const firstName = user?.name.split(' ')[0];

  return (
    <div className="flex min-h-screen flex-col bg-muted/40">
      <header className="flex h-14 items-center justify-end px-6">
        <UserMenu />
      </header>
      <main className="flex flex-1 items-start justify-center px-6 py-12">
        <Card className="w-full max-w-md">
          <CardHeader className="items-center text-center">
            <Logo size={56} motion="calm" className="mx-auto mb-2" />
            <CardTitle className="text-2xl">{firstName ? `Welcome, ${firstName}!` : 'Welcome!'}</CardTitle>
            <CardDescription>
              Create your organization to get started. You can invite your team once it is set up.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CreateOrganizationForm
              autoFocus
              submitLabel="Create and continue"
              onCreated={(org) => {
                toast.success(`${org.name} is ready`);
                navigate(`/app/o/${org.id}`, { replace: true });
              }}
            />
          </CardContent>
        </Card>
      </main>
    </div>
  );
}

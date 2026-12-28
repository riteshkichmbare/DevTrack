import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/hooks/useAuth';
import { useCurrentOrg } from '@/hooks/useCurrentOrg';

const cards = ['Open tasks', 'Pull requests', 'Reality Check findings', 'Active risks'];

export function DashboardPage() {
  const { user } = useAuth();
  const { org } = useCurrentOrg();
  const firstName = user?.name.split(' ')[0];

  return (
    <div>
      <h1 className="text-2xl font-bold">{firstName ? `Hi, ${firstName}` : 'Dashboard'}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Here's what needs your attention{org ? ` in ${org.name}` : ''}.
      </p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((label) => (
          <Card key={label}>
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-semibold">—</CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

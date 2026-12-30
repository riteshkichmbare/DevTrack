import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Logo } from '@/components/Logo';
import { api } from '@/services/api';

type Health = { status: string; database: string };

export function LandingPage() {
  const health = useQuery({ queryKey: ['health'], queryFn: () => api<Health>('/health') });

  return (
    <section className="mx-auto max-w-3xl px-6 py-24 text-center">
      <Logo size={112} glow motion="lively" intro className="mb-10" />
      <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Your development team's intelligence layer</h1>
      <p className="mt-6 text-lg text-muted-foreground">
        Know what your team planned, what actually happened, and what needs attention — all in one workspace.
      </p>
      <div className="mt-10 flex justify-center gap-3">
        <Button size="lg" asChild>
          <Link to="/register">Get started</Link>
        </Button>
        <Button size="lg" variant="outline" asChild>
          <Link to="/app">View dashboard</Link>
        </Button>
      </div>
      <div className="mt-12">
        <Badge variant={health.isError ? 'destructive' : 'secondary'}>
          API:{' '}
          {health.isLoading
            ? 'checking…'
            : health.isError
              ? 'unreachable'
              : `${health.data?.status} · database ${health.data?.database}`}
        </Badge>
      </div>
    </section>
  );
}

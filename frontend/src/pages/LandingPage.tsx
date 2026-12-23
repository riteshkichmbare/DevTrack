import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api';

type Health = { status: string; database: string };

export function LandingPage() {
  const health = useQuery({ queryKey: ['health'], queryFn: () => api<Health>('/health') });

  return (
    <section className="mx-auto max-w-3xl px-6 py-24 text-center">
      <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Your development team's intelligence layer</h1>
      <p className="mt-6 text-lg text-slate-600">
        Know what your team planned, what actually happened, and what needs attention — all in one workspace.
      </p>
      <div className="mt-10 flex justify-center gap-4">
        <Link to="/register" className="rounded-md bg-slate-900 px-5 py-2.5 text-white hover:bg-slate-700">
          Get started
        </Link>
        <Link to="/app" className="rounded-md border border-slate-300 px-5 py-2.5 hover:bg-white">
          View dashboard
        </Link>
      </div>
      <p className="mt-12 text-xs text-slate-400">
        API:{' '}
        {health.isLoading ? 'checking…' : health.isError ? 'unreachable' : `${health.data?.status} (database ${health.data?.database})`}
      </p>
    </section>
  );
}

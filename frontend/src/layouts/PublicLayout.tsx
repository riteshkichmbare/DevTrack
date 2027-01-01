import { AnimatedOutlet, RouteProgress } from '@/components/PageTransition';
import { SiteNav } from '@/components/landing/SiteNav';

export function PublicLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <RouteProgress />
      <SiteNav />
      <main className="flex-1">
        <AnimatedOutlet />
      </main>
    </div>
  );
}

import { Link } from 'react-router-dom';
import { Logo } from '@/components/Logo';

export function NotFoundPage() {
  return (
    <section className="flex min-h-screen flex-col items-center justify-center gap-4">
      <Logo size={80} glow motion="calm" className="mb-4" />
      <h1 className="text-[1.45rem] font-semibold">Page not found</h1>
      <Link to="/" className="underline">Back to home</Link>
    </section>
  );
}

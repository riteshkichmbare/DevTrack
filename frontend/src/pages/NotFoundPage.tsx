import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <section className="flex min-h-screen flex-col items-center justify-center gap-4">
      <h1 className="text-3xl font-bold">Page not found</h1>
      <Link to="/" className="underline">Back to home</Link>
    </section>
  );
}

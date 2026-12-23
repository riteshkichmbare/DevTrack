import { Link } from 'react-router-dom';

export function LoginPage() {
  return (
    <section className="mx-auto max-w-sm px-6 py-20">
      <h1 className="text-2xl font-bold">Log in</h1>
      {/* TODO (auth module): form wired to POST /auth/login */}
      <p className="mt-4 text-sm text-muted-foreground">Login form coming in the auth module.</p>
      <p className="mt-6 text-sm">
        No account? <Link to="/register" className="font-medium underline">Register</Link>
      </p>
    </section>
  );
}

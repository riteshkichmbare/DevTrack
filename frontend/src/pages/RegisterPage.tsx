import { Link } from 'react-router-dom';

export function RegisterPage() {
  return (
    <section className="mx-auto max-w-sm px-6 py-20">
      <h1 className="text-2xl font-bold">Create your account</h1>
      {/* TODO (auth module): form wired to POST /auth/register */}
      <p className="mt-4 text-sm text-muted-foreground">Registration form coming in the auth module.</p>
      <p className="mt-6 text-sm">
        Already registered? <Link to="/login" className="font-medium underline">Log in</Link>
      </p>
    </section>
  );
}

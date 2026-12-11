import type { ReactNode } from "react";

export function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="center">
      <section className="card">
        <h1>{title}</h1>
        {children}
      </section>
    </main>
  );
}

/** One button: Space does the sign-in. `next` is where the person returns to. */
export function LoginScreen({ error, next = "/" }: { error?: string; next?: string }) {
  return (
    <Shell title="Sign in">
      <p className="muted">Use your Space account to continue.</p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <a className="button" href={`/api/auth/login?next=${encodeURIComponent(next)}`}>
        Sign in with Space
      </a>
    </Shell>
  );
}

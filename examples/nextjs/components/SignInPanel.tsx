import { loginErrorMessage } from "../lib/messages";

/** Signed-out screen: optional error banner plus the button that starts the sign-in. Plain link, so no JS needed. */
export function SignInPanel({ title, loginError }: { title: string; loginError?: string }) {
  const message = loginErrorMessage(loginError);
  return (
    <main className="card">
      <h1>{title}</h1>
      {message && (
        <p className="banner" role="alert">
          {message}
        </p>
      )}
      <a className="button" href="/api/auth/login">
        Sign in with Space
      </a>
    </main>
  );
}

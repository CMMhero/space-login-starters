import { redirect } from "next/navigation";
import { Dashboard } from "../components/Dashboard";
import { SignInPanel } from "../components/SignInPanel";
import { getSession } from "../lib/session";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ login_error?: string | string[] }> }) {
  const { login_error } = await searchParams;
  const loginError = Array.isArray(login_error) ? login_error[0] : login_error;
  const session = await getSession();
  // The proxy already sent anonymous visitors away; this is the real check (expired or forged cookie, config change).
  if (!session) {
    if (loginError !== undefined) return <SignInPanel title="Sign-in failed" loginError={loginError} />;
    redirect("/api/auth/login?next=/");
  }
  return (
    <main className="card">
      <h1>Hello, {session.name}</h1>
      <p className="muted">
        {session.email} <span className={`badge ${session.role}`}>{session.role}</span>
      </p>
      <Dashboard isAdmin={session.role === "admin"} />
    </main>
  );
}

import { useState } from "react";
import { api } from "./lib/api";
import { AuthGate, type Session } from "./features/auth/AuthGate";

type Result = { label: string; ok: boolean; text: string };

function Dashboard({ user, role, logout }: Session) {
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(false);

  const call = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      setResult({ label, ok: true, text: JSON.stringify(await fn(), null, 2) });
    } catch (err) {
      setResult({ label, ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="center">
      <section className="card wide">
        <header className="profile">
          {user.picture ? (
            <img className="avatar" src={user.picture} alt="" referrerPolicy="no-referrer" width={56} height={56} />
          ) : (
            <span className="avatar placeholder" aria-hidden="true">
              {user.name.slice(0, 1).toUpperCase()}
            </span>
          )}
          <div>
            <h1>{user.name}</h1>
            <p className="muted">{user.email}</p>
          </div>
          <span className={`badge ${role}`}>{role}</span>
        </header>

        <div className="actions">
          <button type="button" disabled={busy} onClick={() => void call("/api/hello", api.hello)}>
            Call /api/hello
          </button>
          {role === "admin" && (
            <button type="button" disabled={busy} onClick={() => void call("/api/admin/stats", api.adminStats)}>
              Call /api/admin/stats
            </button>
          )}
          <button type="button" className="secondary" onClick={logout}>
            Sign out
          </button>
        </div>

        <div aria-live="polite" aria-busy={busy}>
          {result && (
            <pre className={result.ok ? "result" : "result bad"} aria-label={`Result of ${result.label}`}>
              {result.ok ? result.text : `Error: ${result.text}`}
            </pre>
          )}
        </div>
      </section>
    </main>
  );
}

export function App() {
  return <AuthGate>{(session) => <Dashboard {...session} />}</AuthGate>;
}

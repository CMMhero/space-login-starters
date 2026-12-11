"use client";

import { useState } from "react";

async function show(path: string, set: (text: string) => void) {
  try {
    const res = await fetch(path, { cache: "no-store" });
    set(`${res.status} ${JSON.stringify(await res.json(), null, 2)}`);
    // Any 401 means the session ended: go back through sign-in.
    if (res.status === 401) window.location.assign("/");
  } catch (err) {
    set(`request failed: ${err instanceof Error ? err.message : err}`);
  }
}

export function Dashboard({ isAdmin }: { isAdmin: boolean }) {
  const [out, setOut] = useState("");

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.assign("/signed-out");
  }

  return (
    <section>
      <div className="row">
        <button type="button" onClick={() => show("/api/hello", setOut)}>
          Call /api/hello
        </button>
        {isAdmin && (
          <button type="button" onClick={() => show("/api/admin/stats", setOut)}>
            Call /api/admin/stats
          </button>
        )}
        <button type="button" className="ghost" onClick={signOut}>
          Sign out
        </button>
      </div>
      {out && <pre>{out}</pre>}
    </section>
  );
}

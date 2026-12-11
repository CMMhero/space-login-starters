import { Shell } from "./LoginScreen";

/** After Sign out: this app's session is over, Space's is not, so one click signs back in. */
export function SignedOutScreen() {
  return (
    <Shell title="You're signed out">
      <p className="muted">Your Space session is still active. Sign back in any time.</p>
      <a className="button" href="/api/auth/login?next=%2F">
        Sign in with Space
      </a>
    </Shell>
  );
}

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, ApiError, setUnauthorizedHandler, type Me, type Role } from "../../lib/api";
import { mayBounce } from "./bounce-guard";
import { loginErrorMessage } from "./login-errors";
import { LoginScreen } from "./LoginScreen";
import { SignedOutScreen } from "./SignedOutScreen";

type State =
  | { status: "loading" }
  | { status: "out"; screen: "redirecting" | "login" | "signed-out"; unconfigured?: boolean }
  | { status: "in"; me: Me };

export interface Session {
  user: Me["user"];
  role: Role;
  logout: () => void;
}

const here = () => `${window.location.pathname}${window.location.search}`;
const toLogin = () => window.location.replace(`/api/auth/login?next=${encodeURIComponent(here())}`);

/**
 * Asks /api/auth/me. 200 renders the app. A 401 with signed_out shows the signed-out screen; any other 401 jumps to
 * the login route once (see bounce-guard). `?login_error=` and a 503 (not configured) show the button page with a message.
 * A later 401 from the API re-runs the check.
 */
export function AuthGate({ children }: { children: (session: Session) => ReactNode }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const loginError = loginErrorMessage(new URLSearchParams(window.location.search).get("login_error"));

  const decide = useCallback(() => {
    api
      .me()
      .then((me) => setState({ status: "in", me }))
      .catch((err: unknown) => {
        const unconfigured = err instanceof ApiError && err.status === 503;
        if (unconfigured || loginError) return setState({ status: "out", screen: "login", unconfigured });
        if (err instanceof ApiError && err.signedOut) return setState({ status: "out", screen: "signed-out" });
        if (!mayBounce()) return setState({ status: "out", screen: "login" });
        setState({ status: "out", screen: "redirecting" });
        toLogin();
      });
  }, [loginError]);

  useEffect(decide, [decide]);

  useEffect(() => {
    setUnauthorizedHandler(decide);
    return () => setUnauthorizedHandler(undefined);
  }, [decide]);

  const logout = useCallback(() => {
    api
      .logout()
      .catch(() => undefined) // Even if the call fails, the next 401 sends the user to sign in again.
      .then(() => setState({ status: "out", screen: "signed-out" }));
  }, []);

  if (state.status === "loading" || (state.status === "out" && state.screen === "redirecting")) {
    return <div className="center" aria-busy="true" aria-live="polite" role="status" aria-label="Loading" />;
  }
  if (state.status === "out") {
    if (state.screen === "signed-out") return <SignedOutScreen />;
    return <LoginScreen error={state.unconfigured ? loginErrorMessage("config") : loginError} next="/" />;
  }
  return <>{children({ user: state.me.user, role: state.me.role, logout })}</>;
}

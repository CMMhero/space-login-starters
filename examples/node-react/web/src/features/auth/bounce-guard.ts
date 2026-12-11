export const BOUNCE_KEY = "space-login:auto-login-at";
export const BOUNCE_WINDOW_MS = 15_000;

/**
 * True when it is fine to jump to the login route automatically; false when this tab already did so within the
 * last 15 s (the sign-in is not sticking, so show the button instead of looping). Records the jump when allowed.
 * Without a usable sessionStorage there is no guard.
 */
export function mayBounce(now: number = Date.now()): boolean {
  try {
    const last = Number(sessionStorage.getItem(BOUNCE_KEY));
    if (last && now - last < BOUNCE_WINDOW_MS) return false;
    sessionStorage.setItem(BOUNCE_KEY, String(now));
  } catch {
    // sessionStorage missing or blocked: no guard; the login_error page still ends a failing sign-in.
  }
  return true;
}
